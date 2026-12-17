import { useSettings } from '../settings.js'
import { executeCustomWebSearch, type CustomWebSearchConfig } from '../api/webSearch.js'
import type { ClientToolDefinition } from '../api/types.js'
import type { AgentTool } from './tools.js'
import { fail, ok, str } from './tools.js'

/**
 * 自定义联网搜索 Agent 工具（2.7.68 反馈修复）：
 * 原版 DeepChat 通道移植只覆盖官方 DeepSeek provider——client.ts 在原生
 * Anthropic 协议下自己跑 web_search 的 tool_use 循环。第三方自定义模型
 * （provider='other'）没有 DeepSeek 服务端工具，`supportsServerTools` 为假
 * 导致智能搜索按钮整体置灰，用户配好的自定义搜索端点完全用不上。
 * 本工具补齐这条路径：provider='other' 且通道就绪时由 requestPlan 按
 * 搜索开关注入定义，执行复用同一个 executeCustomWebSearch，走 store 的
 * 通用客户端工具往返循环（四种协议由 providerStream 统一翻译）。
 * 可用性只跟随「搜索开关 + 通道配置」，与浏览器 Agent 工具总开关解耦：
 * 搜索是输入栏能力，不是 Agent 工具页里的那个总开关。
 */
export const WEB_SEARCH_TOOL_ID = 'web_search'

/** 自定义搜索通道是否就绪：模式为 custom 且填了端点 */
export const customSearchReady = (): boolean => {
  const channel = useSettings.getState().webSearchChannel
  return channel.mode === 'custom' && channel.endpoint.trim() !== ''
}

/** 把设置里的通道映射成执行配置；未就绪返回 null（工具不注册、不执行） */
const liveChannelConfig = (): CustomWebSearchConfig | null => {
  const channel = useSettings.getState().webSearchChannel
  if (channel.mode !== 'custom' || channel.endpoint.trim() === '') {
    return null
  }
  return {
    endpoint: channel.endpoint,
    method: channel.method,
    apiKey: channel.apiKey,
    queryParam: channel.queryParam,
    maxResults: channel.maxResults,
    customHeaders: channel.customHeaders,
  }
}

/**
 * 下发给第三方协议的工具定义：形状与 requestPlan 注入的其它客户端工具一致
 * （name/description/input_schema，无 type 字段——providerStream 会把带 type
 * 的工具判为 DeepSeek 服务端工具并直接拒绝）。
 */
export const webSearchToolDefinition = (): ClientToolDefinition => ({
  name: WEB_SEARCH_TOOL_ID,
  description:
    '通过用户配置的自定义搜索端点联网搜索，获取实时信息与网页内容。' +
    '当问题涉及最新新闻、时效数据、你不确定的事实或用户明确要求联网查证时调用。' +
    'query 传检索词（多个词用空格分隔，尽量具体）。' +
    '返回编号结果列表：每条含标题、URL 与摘要；请基于结果回答并给出来源链接。',
  input_schema: {
    type: 'object',
    properties: {
      query: { type: 'string', description: '检索关键词' },
    },
    required: ['query'],
    additionalProperties: false,
  },
})

/**
 * 执行期解析：web_search 不进 allAgentTools 注册表——注册表会被
 * enabledAgentTools() 在 Agent 主开关打开时无条件注入，等于搜索端点
 * 一配好就永远暴露给模型，绕过了输入栏的搜索开关。它的启用条件是
 * 「搜索开关 + 通道就绪」，所以只在 runAgentToolCall 里按名字解析。
 */
export const resolveWebSearchTool = (name: string): AgentTool | undefined => {
  if (name !== WEB_SEARCH_TOOL_ID || !customSearchReady()) {
    return undefined
  }
  const tool: AgentTool = {
    id: WEB_SEARCH_TOOL_ID,
    label: '联网搜索',
    labelEn: 'Web search',
    summary: '用自定义搜索通道联网检索实时信息。',
    summaryEn: 'Search the web through the custom search channel.',
    description:
      '调用「设置 → 模型 → 服务通道 → 联网搜索」配置的自定义搜索端点。' +
      'query 传检索词，返回带标题、URL 与摘要的结果列表。',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '检索关键词' },
      },
      required: ['query'],
      additionalProperties: false,
    },
    risk: 'network',
    requiresApproval: false,
    timeoutMs: 60_000,
    run: async (input, context) => {
      const query = str(input, 'query').trim()
      if (query === '') {
        return fail('query 不能为空。')
      }
      // 执行时重读设置：通道可能在会话中途被关掉或改端点
      const live = liveChannelConfig()
      if (!live) {
        return fail('联网搜索通道已在设置中关闭或未填写端点。')
      }
      context.progress('正在联网搜索…')
      try {
        const { toolOutputText } = await executeCustomWebSearch(query, live, context.signal)
        return ok(toolOutputText)
      } catch (error) {
        return fail(`搜索失败：${error instanceof Error ? error.message : String(error)}`)
      }
    },
  }
  return tool
}
