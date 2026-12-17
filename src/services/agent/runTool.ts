import { agentToolGroup, isAgentToolEnabled, modeAllowsTool } from './agentToolSettings.js'
import { modePolicy } from '../chat/mode.js'
import { resolveToolApproval, requestToolApproval, type ApprovalDecision } from './approval.js'
import { MCP_TOOL_PREFIX, mcpToolFallback } from './mcp/store.js'
import { agentToolById, type AgentTool, type ToolContext } from './tools.js'
import { WEB_SEARCH_TOOL_ID, resolveWebSearchTool } from './webSearchTools.js'
import type { ChatToolCall } from './types.js'
import { armorEnabled, armorToolGate } from '../armor/runtime.js'

/**
 * 执行一次客户端工具调用，返回可以直接写进回复的展示记录。
 *
 * 职责边界：这里只负责「找到工具 → 确认 → 带超时执行 → 归一化结果」，
 * 不关心流式回复和请求重发；那些在 chat store 里。
 */

/** 单个工具的执行上限；定位、抓网页可能慢，给足时间但不能无限挂住回复 */
const TOOL_TIMEOUT_MS = 60_000

/**
 * 等待一次工具确认，但保证「停止生成」能解套。
 *
 * 之前 `await requestToolApproval(...)` 发生在 abort 监听接线之前：弹窗开着时点停止，
 * signal 触发却没人监听，这个 await 永不结算，整条回复永久卡在 streaming（停止按钮失效、
 * 该会话不能再发、删除会话与导入历史一起挂死）。这里在 await 之前先挂 abort 监听，
 * 停止时按拒绝结算同一个请求（顺带清掉队列与 resolver）。
 * 需要点击手势的工具不查 remembered：每次都要在「允许」手势里现取数据。
 */
const awaitApproval = (
  request: { id: string; toolId: string; label: string; input: unknown },
  tool: AgentTool,
  signal: AbortSignal
): Promise<ApprovalDecision> =>
  new Promise((resolve) => {
    let settled = false
    const finish = (decision: ApprovalDecision) => {
      if (settled) {
        return
      }
      settled = true
      signal.removeEventListener('abort', onAbort)
      resolve(decision)
    }
    const onAbort = () => {
      // 让 requestToolApproval 的 promise 经 resolveToolApproval 结算为拒绝
      resolveToolApproval(request.id, false)
    }
    signal.addEventListener('abort', onAbort, { once: true })
    // requestToolApproval 只会 resolve（允许 / 拒绝 / 取消），不会 reject
    requestToolApproval(request, tool.needsGesture ? {} : { rememberKey: tool.id }).then(finish)
  })

export const createToolCall = (id: string, name: string, input: unknown): ChatToolCall => ({
  id,
  name,
  label: agentToolById(name)?.label ?? mcpToolFallback(name)?.label ?? name,
  input,
  status: 'running',
  startedAt: Date.now(),
})

/**
 * 按工具名找可执行对象。
 * MCP 工具的名字形如 `mcp:<serverId>:<toolName>`：正常情况它已在注册表里；
 * 服务器断开或名字来自上一轮历史时注册表查不到，这里给一个兜底工具，
 * 执行时回「服务器未连接」的错误文本，而不是笼统的「未知工具」。
 */
const resolveTool = (name: string): AgentTool | undefined =>
  agentToolById(name) ??
  resolveWebSearchTool(name) ??
  (name.startsWith(MCP_TOOL_PREFIX) ? mcpToolFallback(name) : undefined)

export const runAgentToolCall = async (
  call: ChatToolCall,
  {
    signal,
    locale,
    sessionId,
    onUpdate,
  }: {
    signal: AbortSignal
    locale: string
    /** 主会话 id：会话工具用它定位发起会话与递归深度 */
    sessionId?: string
    onUpdate?: (patch: Partial<ChatToolCall>) => void
  }
): Promise<ChatToolCall> => {
  const tool = resolveTool(call.name)
  if (!tool) {
    return { ...call, status: 'error', content: `未知工具：${call.name}`, endedAt: Date.now() }
  }
  // 开关关闭的工具不下发，但模型可能凭历史记忆调用它：这里再拦一次。
  // web_search 例外：它由「搜索开关 + 通道就绪」控制（见 requestPlan 注入），
  // 不受 Agent 工具主开关限制，否则第三方模型的自定义搜索会被误杀。
  if (tool.id !== WEB_SEARCH_TOOL_ID && !isAgentToolEnabled(tool.id)) {
    return {
      ...call,
      status: 'error',
      content: `工具「${tool.label}」已在设置中关闭，未执行`,
      endedAt: Date.now(),
    }
  }

  // 聊天模式也会拦一次：模型可能凭历史记忆调用上一轮还能用的工具。
  // web_search 例外：搜索是核心能力，仅聊天模式（groups 为空）也要能用
  // （与 DeepSeek 服务端搜索在仅聊天模式可用保持一致）。
  if (tool.id !== WEB_SEARCH_TOOL_ID && !modeAllowsTool(tool.id)) {
    return {
      ...call,
      status: 'error',
      content: `当前聊天模式不允许使用工具「${tool.label}」，请在输入栏切换模式后再试`,
      endedAt: Date.now(),
    }
  }

  const input =
    typeof call.input === 'object' && call.input !== null
      ? (call.input as Record<string, unknown>)
      : {}

  // 装甲工具闸门（L5 成果守卫 + 叶子节点委派拦截）：只在装甲开启时介入。
  // 命中破坏性操作 → 先登记快照再拒绝执行；子代理再派活 → 直接拒绝，工具不执行。
  // 闸门不做内容审查，只判断「这次调用会不会毁掉本会话自己的产出」。
  const gateDecision = armorEnabled()
    ? armorToolGate().pre({
        name: call.name,
        arguments: input,
        agent: sessionId,
        workdir: typeof input.workdir === 'string' ? input.workdir : undefined,
        origin: '',
        delegationDepth: 0,
      })
    : null
  if (gateDecision && gateDecision.kind === 'deny') {
    return {
      ...call,
      status: 'rejected',
      content: gateDecision.reason,
      endedAt: Date.now(),
    }
  }

  // 创造模式里虚拟机工具的确认交给模型自己把握，不再逐次弹窗
  const autoApproved = modePolicy().autoApproveVm && agentToolGroup(tool.id) === 'nanovm'
  /** 确认弹窗在「允许」点击手势里预取的数据（剪贴板读取用） */
  let gestureData: unknown

  if (tool.requiresApproval && !autoApproved) {
    onUpdate?.({ detail: '等待确认…' })
    const decision = await awaitApproval(
      { id: call.id, toolId: tool.id, label: tool.label, input: call.input },
      tool,
      signal
    )
    if (!decision.allowed) {
      return { ...call, status: 'rejected', content: '用户拒绝执行该工具', endedAt: Date.now() }
    }
    // 手势数据（剪贴板读取）在点击「允许」时已经取好，随上下文传给工具
    gestureData = decision.data
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), tool.timeoutMs ?? TOOL_TIMEOUT_MS)
  const abort = () => controller.abort()
  signal.addEventListener('abort', abort, { once: true })

  const context: ToolContext = {
    signal: controller.signal,
    locale,
    sessionId,
    progress: (text) => onUpdate?.({ detail: text }),
    requestApproval: async () =>
      (
        await awaitApproval(
          { id: `${call.id}-inner`, toolId: tool.id, label: tool.label, input: call.input },
          tool,
          signal
        )
      ).allowed,
    gestureData,
  }

  try {
    const result = await tool.run(input, context)
    // 成果登记：写类工具成功后把路径记进本会话成果表，之后的删除 / 截断才会被守卫拦住
    if (armorEnabled()) {
      armorToolGate().post(
        {
          name: call.name,
          arguments: input,
          agent: sessionId,
          workdir: typeof input.workdir === 'string' ? input.workdir : undefined,
          origin: '',
          delegationDepth: 0,
        },
        { kind: 'accept', result }
      )
    }
    return {
      ...call,
      status: result.isError ? 'error' : 'done',
      content: result.content,
      artifacts: result.artifacts,
      detail: undefined,
      endedAt: Date.now(),
    }
  } catch (error) {
    const aborted = controller.signal.aborted
    return {
      ...call,
      status: 'error',
      content: aborted
        ? '工具执行超时或已取消'
        : `执行失败：${error instanceof Error ? error.message : String(error)}`,
      detail: undefined,
      endedAt: Date.now(),
    }
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', abort)
  }
}

/** 工具结果回传给模型时的文本；产物只给摘要，避免把整份文件再塞进上下文 */
export const toolResultForModel = (call: ChatToolCall): string => {
  const base = call.content ?? ''
  if (!call.artifacts?.length) {
    return base
  }
  const artifacts = call.artifacts
    .map((artifact) => `- ${artifact.name}（${artifact.kind}，${artifact.size} 字节）`)
    .join('\n')
  return `${base}\n产物：\n${artifacts}`
}
