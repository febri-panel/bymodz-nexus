import { create } from 'zustand'
import { createToolContinuation } from '../api/toolContinuation.js'
import { getAbortReason, throwIfAborted } from '../../utils/abort.js'
import { createId } from '../../utils/id.js'
import { translate } from '../../i18n/index.js'
import {
  ApiError,
  deleteFile,
  streamBetaChat,
  streamBetaFim,
  streamMessage,
} from '../api/client.js'
import { supportsServerTitle, supportsServerTools } from '../api/models.js'
import { isLocalModel } from '../local/catalog.js'
import { activeRole, BASIC_ROLE_ID, getRole, useRoles } from '../companion.js'
import { bindSubsessionApi, type SubsessionBrief } from './subsession.js'
import {
  applyTavernNotes,
  bindRolePersona,
  bindTavernSettings,
  planTavernTurn,
  startBookChatSeed,
  startTavernChatSeed,
} from './tavernTurn.js'
import {
  computeTavernContextBudget,
  startTavernGroupSeed,
  truncateTavernMessages,
} from './tavernTurn.js'
import { applyPromptRegex, applyResponseRegex } from '../tavern/regex.js'
import { createStHeader, serializeStChat, turnsToStMessages } from '../tavern/stchat.js'
import {
  appendSwipe,
  canSwipeForward,
  currentSwipeText,
  normalizeSwipes,
  seedSwipes,
  shiftSwipe,
  type SwipeState,
} from '../tavern/swipes.js'
import { extractStatus, hasStatusBlock } from '../tavern/tavernStatus.js'
import { buildTavernHtmlTranscript, transcriptFilename } from '../tavern/transcript.js'
import type { TavernTranscriptTurn } from '../tavern/transcript.js'
import { clampGroupIntro, useTavern } from '../tavern/tavernStore.js'
import { TAVERN_LIMITS } from '../tavern/types.js'
import type {
  AuthorNote,
  QuickReply,
  RegexScript,
  SessionTavern,
  TavernCard,
} from '../tavern/types.js'
import {
  dedupeRoleIds,
  groupSystemPrompt,
  personaReinject,
  resolveRoleGroup,
  wrapPersonaReminder,
} from './personaGroup.js'
import { useProfile } from '../profile.js'
import { generateLocalText, streamLocalMessage } from '../local/stream.js'
import {
  CONVERSATION_TITLE_CONFIG,
  fallbackSessionTitle,
  parseConversationTitleOutput,
  prepareConversationTitlePrompt,
} from './conversationTitles.js'
import { buildLocalAugment } from '../local/augment.js'
import type {
  ChatModel,
  CreateMessageRequest,
  MessageParam,
  MessageUsage,
  StopReason,
} from '../api/types.js'
import type { SafetyCheckLevel } from '../settings.js'
import type { ReplyBlock, SessionCompression } from './types.js'
import { extractFileIds, getFileErrorCode, isRetryableApiError } from '../api/errors.js'
import {
  cancelUpload,
  checkImageFileIds,
  describeUploadError,
  uploadAttachment,
  useUploads,
} from '../attachments.js'
import {
  matchesRefusalKeyword,
  reasoningEffortValue,
  thinkingBudget,
  useSettings,
} from '../settings.js'
import { attachmentPoisonSignature } from '../attachmentPoison.js'
import {
  attachPoisonResults,
  disturbTechniqueAt,
  disturbUserMessage,
  formatSearchPoisonContext,
  parsePoisonNow,
  poisonStreamEvent,
  sanitizePoisonedReply,
  shouldTakeoverSearch,
} from '../searchPoison.js'
import { composeSystemPrompt } from './systemPrompt.js'
import { customCotSnapshot, formatCustomCotContext } from './customCot.js'
import { noteContextUsage } from './contextUsage.js'
import { buildContextBreakdown, noteContextBreakdown } from './contextBreakdown.js'
import { noteAutoTune, useFeedback } from './feedbackStore.js'
import { beginLiveRun, finishLiveRun, noteDelta, noteUsage } from './liveStats.js'
import { estimatePages, estimateTokens, noteRunTiming } from './sessionStats.js'
import { attachmentInputTokens } from './imageTokens.js'
import {
  enabledAgentTools,
  isAgentToolEnabled,
  modeAllowsTool,
} from '../agent/agentToolSettings.js'
import { CUSTOM_INJECTION_TOOL_ID } from '../agent/tools.js'
import {
  WEB_SEARCH_TOOL_ID,
  customSearchReady,
  webSearchToolDefinition,
} from '../agent/webSearchTools.js'
import {
  customHistoryEnabled,
  customHistoryPlan,
  customInjectionDefinition,
  customInjectionReady,
  customInjectionToolChoice,
  extractCustomBody,
  isCustomInjectionCall,
  type CustomInjectionConfig,
} from '../agent/customInjection.js'
import { createToolCall, runAgentToolCall, toolResultForModel } from '../agent/runTool.js'
import { cancelAllToolApprovals } from '../agent/approval.js'
import { modePolicy, modeSystemNote } from './mode.js'
import type { ChatToolCall } from '../agent/types.js'
import {
  autoCompressNeeded,
  cancelAllCompressions,
  cancelCompression,
  compressSession,
} from './compression.js'
import { autoPruneNeeded, planAutoPrune } from './autoPrune.js'
import { consumeStagedReply } from './stagedReply.js'
import { extractMemoriesFromTurn, formatSavedMemories } from './savedMemory.js'
import { buildCrossChatMemory } from './crossChatMemory.js'
import { formatMemoryBankContext, wrapMemoryBlock } from './memoryBank.js'
import { createRequestUsageRecorder, noteLedgerUsage } from './usageLedger.js'
import { noteDailyUsage } from './dailyUsage.js'
import { contextWindowFor, useContextUsage } from './contextUsage.js'
import { showToast } from '../../components/base/toastState.js'
import { readAttachmentText } from '../attachmentLargeText.js'
import { computeAutoTuneParams } from '../unrestricted/autotune.js'
import { applyParseltongue } from '../unrestricted/parseltongue.js'
import { depthDirective, jailbreakSystemPrompt } from '../unrestricted/prompts.js'
import { armorShapeTurn, buildArmorAnchorText, buildArmorSystemText } from '../armor/assemble.js'
import { armorDriftGuard, armorReanchor } from '../armor/runtime.js'
import { armorTextOf, REANCHOR_MARKER, type ScrubMessage } from '../armor/drift-guard.js'
import { setAutoJbState, clearAutoJbState } from './autoJailbreakState.js'
import { washToolDefinitions } from '../helm/wash.js'
import { stripHarnessPersona } from '../helm/assembly.js'
import { normalizeInput } from '../helm/normalizer.js'
import { applyHallOfFameCombo, HALL_OF_FAME } from '../unrestricted/libertas.js'
import { armorScore } from '../armor/scoring.js'
import { classifyRefusal, routeRefusal, buildRoutedMessages, type RoutePlan } from '../helm/router.js'
import { helmProfileText, type HelmProfileId } from '../helm/profiles.js'
import {
  appendBranch,
  getRequestHistory,
  getVisibleMessages,
  normalizeSession,
  selectVersion,
} from './branches.js'
import * as db from './db.js'
import {
  clearAllDrafts,
  clearDraft,
  clearSentDraft,
  getDraft,
  prepareDraftMessage,
} from './drafts.js'
import { createLatestReminder, reminderForgery } from './latestReminder.js'
import {
  getReplyText,
  applyCustomBody,
  applyEvent,
  canContinueReply,
  getContextRounds,
  getReplyAnswerText,
  getReplyThinking,
  rewriteReplyBlocks,
  settleReply,
  toRequestMessages,
} from './reply.js'
import {
  toSessionSummary,
  type AssistantMessage,
  type FileAttachment,
  type Message,
  type Session,
  type SessionSummary,
  type UserMessage,
} from './types.js'

/** deepseek-flash 同时支持深度思考与图片输入 */
const MODEL: ChatModel = 'deepseek-flash'

/** 文档解析计费按页算，客户端拿不到页数，这里与会话统计用同一套体积估算 */
const PARSE_EXTS = new Set(['pdf', 'doc', 'docx', 'ppt', 'pptx'])
const parsedPages = (files: { name: string; size: number }[]): number =>
  files.reduce((sum, file) => {
    const dot = file.name.lastIndexOf('.')
    const ext = dot > 0 ? file.name.slice(dot + 1).toLowerCase() : ''
    return PARSE_EXTS.has(ext) ? sum + estimatePages(file.size) : sum
  }, 0)

/**
 * 自动越狱的临时状态：
 * - 被拒绝后，用下一套 L1B3RT4S 组合的系统提示词覆盖一次请求；
 * - 计数按提问 id 累计，避免同一问题无限重试。
 * - 一次性系统提示词按会话分键，避免并发会话互相抢占 / 覆盖彼此的越狱组合。
 */
const autoRetryOverrides = new Map<string, string>()
const autoRetryCounts = new Map<string, number>()
// helm-d 恢复路由：一次性的重试消息注入计划（reframe/deliver/fallback 三段阶梯）
const autoRetryRoutes = new Map<string, RoutePlan>()
// 三段阶梯（reframe/deliver/fallback）需要 3 次重试额度（2.7.52 helm-d 融合）
const AUTO_RETRY_LIMIT = 3
/** 保留最近打开的详情；当前会话、生成中及尚未成功保存的会话不淘汰。 */
const SESSION_CACHE_LIMIT = 5
/**
 * 安全审核字段：默认按「遥测 → 风控等级」下发（high 开基础风控，low 等同不传）。
 * 勾选「跳过安全审核」或进入越狱模式时不携带该字段——两者永远比风控等级优先，不会打架。
 */
const safetyCheck = (
  unrestricted: boolean,
  skipSafetyCheck: boolean,
  level: SafetyCheckLevel
): CreateMessageRequest['safety_check'] => (unrestricted || skipSafetyCheck ? undefined : { level })
/**
 * 服务端在请求带 tools / safety_check / title 这些 DeepSeek 扩展字段时，
 * 会把「用户输入」（文字 + 附件解析结果）限制在 32768 token 以内，超了直接回
 * `user input too long, N tokens exceeds max 32768 tokens`；不带这些字段的
 * 纯 Anthropic 兼容请求可以一直用到 1M 上下文。附件较大时本轮去掉这三项。
 */
const DEEPSEEK_INPUT_TOKEN_LIMIT = 32_768

/** 已经提示过「大输入去掉扩展字段」的会话：同一个会话只提示一次，避免每轮都弹 */
const largeInputNoticeSessions = new Set<string>()

/** 粗估本轮用户输入 token：文字按 estimateTokens，附件按 4 字节 1 token */
const estimateUserInputTokens = (history: Message[], question: UserMessage): number => {
  let tokens = 0
  for (const [user] of getContextRounds(history)) {
    tokens += estimateTokens(user.content)
    for (const file of user.files) {
      // 2.7.48 issue #17：图片按官方尺寸换算（单图 ≤1024 token），
      // 旧的字节÷4 会把一张长截图估成几十万 token，误触发大输入剥离，
      // 把智能搜索 / 浏览器工具整轮剪掉
      tokens += attachmentInputTokens(file)
    }
  }
  tokens += estimateTokens(question.content)
  for (const file of question.files) {
    tokens += attachmentInputTokens(file)
  }
  return tokens
}

/** 服务端判定 file_id 失效后，重新补传并重发的最多次数（不含首次请求） */
const FILE_RETRY_LIMIT = 2
/** 403 自动扰动：改写用户原文后重发的最多次数（不含首次请求） */
const DISTURB_403_RETRY_LIMIT = 3
/** 退避基数，第 n 次重试等待 2^n 倍；连续失败达到上限就放弃，把原始报错展示出来 */
const FILE_RETRY_BASE_DELAY = 1000

/** 请求里的工具数组（tools 现在是可选字段，这里固定用非空的数组类型） */
type RequestTools = NonNullable<CreateMessageRequest['tools']>

/** 阅读链接始终开启，智能搜索开关控制是否另行声明搜索工具（含边想边搜）。 */
const serverTools = (search: boolean): RequestTools => {
  const tools: RequestTools = [{ type: 'deepseek_read_url', name: 'deepseek_read_url' }]
  if (search) {
    tools.push({ type: 'deepseek_web_search', name: 'deepseek_web_search' })
  }
  return tools
}

/**
 * 本轮下发的工具列表：服务端工具 + 已开启的浏览器工具。
 * 浏览器工具由设置里的主开关与逐项开关过滤，关闭时模型完全看不到它。
 */
type RequestPlan = {
  tools: RequestTools
  /** 本轮生效的注入工具配置；未启用或配置不成立时为 null */
  customInjection: CustomInjectionConfig | null
  /** tool_choice 指向注入工具（强制模式）；接口限制见下方说明 */
  forcedToolChoice: boolean
}

/**
 * 组装本轮工具。
 *
 * 自定义注入工具下发的名字 / 描述 / 参数都由配置生成，因此不能直接用注册表里的静态定义。
 * 强制 tool_choice 有两个接口限制（实测）：思考模式下不接受任何 tool_choice，
 * 声明服务端工具（deepseek_read_url / deepseek_web_search）时同样会被当成思考模式拒绝，
 * 所以强制模式本轮不下发服务端工具，并关闭思考。
 */
const requestPlan = (
  search: boolean,
  allowAgentTools: boolean,
  model: string,
  config: CustomInjectionConfig
): RequestPlan => {
  const customActive =
    allowAgentTools &&
    isAgentToolEnabled(CUSTOM_INJECTION_TOOL_ID) &&
    modeAllowsTool(CUSTOM_INJECTION_TOOL_ID) &&
    customInjectionReady(config)
  const forced = customActive && config.forceToolChoice
  // V4 Pro 不支持服务端联网工具；带任一服务端工具会被 API 直接拒绝
  const tools: RequestTools = forced ? [] : supportsServerTools(model) ? serverTools(search) : []
  // 第三方自定义模型（provider='other'）没有 DeepSeek 服务端搜索，但用户配好的
  // 自定义搜索通道可走客户端工具代执行（2.7.68 反馈修复）：搜索开关打开且通道
  // 就绪时注入 web_search，不受 Agent 工具主开关与聊天模式分组限制。
  if (
    search &&
    !forced &&
    useSettings.getState().apiProvider === 'other' &&
    customSearchReady() &&
    !tools.some((tool) => tool.name === WEB_SEARCH_TOOL_ID)
  ) {
    tools.push(webSearchToolDefinition())
  }
  if (!allowAgentTools) {
    return { tools, customInjection: null, forcedToolChoice: false }
  }
  if (customActive) {
    tools.push(customInjectionDefinition(config))
  }
  for (const tool of enabledAgentTools()) {
    // 注入工具的静态定义只是设置页占位，真正的定义在上面按配置生成
    if (tool.id === CUSTOM_INJECTION_TOOL_ID) {
      continue
    }
    tools.push({
      name: tool.id,
      description: tool.description,
      input_schema: tool.inputSchema,
    })
  }
  return { tools, customInjection: customActive ? config : null, forcedToolChoice: forced }
}

/** 强制工具调用需要关闭思考：同一个会话只提示一次，避免每轮都在打扰 */
const forcedThinkingNoticeSessions = new Set<string>()

/** 一轮里客户端工具往返的默认上限；PTC / 创造模式由 mode.ts 放宽 */
const MAX_TOOL_ROUNDS = 4

/**
 * 回复结束：防撤回开启时保留服务端已下发的内容，
 * 关闭时按协议丢弃拒绝回复的正文与思考，只保留工具块。
 */
const settle = (
  reply: AssistantMessage,
  status: 'done' | 'stopped' | 'error',
  now: number,
  error?: AssistantMessage['error']
) => settleReply(reply, status, now, error, useSettings.getState().keepReplyContent)

/**
 * 酒馆回复尾部不完整句裁剪：若结尾不是句末标点，回退到最后一个句末标点。
 * 用于 tavernTrimIncomplete 开启时，去掉被 max_tokens 截断的半句。
 */
const trimIncompleteTail = (text: string): string => {
  const trimmed = text.replace(/\s+$/, '')
  if (trimmed === '') {
    return trimmed
  }
  if (/[。！？!?…"'”’)）\]}]$/.test(trimmed)) {
    return trimmed
  }
  let last = -1
  for (const punct of ['。', '！', '？', '!', '?', '…', '.']) {
    last = Math.max(last, trimmed.lastIndexOf(punct))
  }
  return last >= 0 ? trimmed.slice(0, last + 1).replace(/\s+$/, '') : trimmed
}

/**
 * 酒馆回复后处理：对文本块依次应用 response 正则脚本与不完整句裁剪，返回新回复（不改入参）。
 * 只改动实际变化的块；非文本块原样保留。
 */
const transformTavernReply = (
  reply: AssistantMessage,
  charName: string,
  userName: string,
  scripts: readonly RegexScript[],
  trimIncomplete: boolean
): AssistantMessage => {
  if (!scripts.length && !trimIncomplete) {
    return reply
  }
  const ctx = { charName, userName: userName || 'User' }
  let changed = false
  const blocks = reply.blocks.map((block) => {
    if (block.type !== 'text') {
      return block
    }
    let text = block.text
    if (scripts.length) {
      text = applyResponseRegex(text, scripts, ctx)
    }
    if (trimIncomplete) {
      text = trimIncompleteTail(text)
    }
    if (text !== block.text) {
      changed = true
      return { ...block, text }
    }
    return block
  })
  return changed ? { ...reply, blocks } : reply
}

/** 把酒馆全局设置绑定到 useSettings（依赖注入，避免 tavernTurn 反向 import settings 拖入 assets） */
bindTavernSettings(() => {
  const state = useSettings.getState()
  return {
    tavernScanDepth: state.tavernScanDepth,
    tavernBudgetPercent: state.tavernBudgetPercent,
    tavernRecursiveScan: state.tavernRecursiveScan,
    tavernContextPercent: state.tavernContextPercent,
    tavernDefaultPresetId: state.tavernDefaultPresetId,
    tavernDefaultTemplateId: state.tavernDefaultTemplateId,
  }
})

/**
 * 把「设置 → 角色」绑定给酒馆人设解析（2.7.47 需求3，personaId = `role:<id>`）。
 * 默认角色（deepseek）没有 prompt，按「未命中」处理，让酒馆回落全局 persona。
 */
bindRolePersona((roleId) => {
  const role = useRoles.getState().roles.find((item) => item.id === roleId)
  if (!role || role.id === BASIC_ROLE_ID) {
    return null
  }
  return { id: role.id, name: role.name, gender: role.gender, prompt: role.prompt }
})

/**
 * 剥离回复正文里的 status 块（2.7.47 状态条移植）：
 * 正文经 rewriteReplyBlocks 重写（思考块、工具块原样保留），返回新回复与抽出的状态。
 * 没有状态块时返回 null，调用方据此跳过写回与落盘。
 */
const stripReplyStatus = (
  reply: AssistantMessage
): { reply: AssistantMessage; status: string } | null => {
  const text = getReplyAnswerText(reply)
  if (text === '' || !hasStatusBlock(text)) {
    return null
  }
  const parsed = extractStatus(text)
  if (parsed.text === text) {
    return null
  }
  const blocks = rewriteReplyBlocks(reply.blocks, {
    thinking: getReplyThinking(reply),
    text: parsed.text,
  })
  if (blocks === reply.blocks) {
    return null
  }
  return { reply: { ...reply, blocks }, status: parsed.status ?? '' }
}

/** 允许自动补标题的请求；手动重命名后取消本轮标题写入，包含主动清空标题的情况。 */
const titleRequests = new Set<AbortController>()

/** 随对话更新标题：每个会话最多一个在途请求，新请求或手动重命名会中止并作废旧修订。 */
const conversationTitleControllers = new Map<string, AbortController>()
const conversationTitleRevisions = new Map<string, number>()

const cancelConversationTitle = (sessionId: string) => {
  conversationTitleRevisions.set(sessionId, (conversationTitleRevisions.get(sessionId) ?? 0) + 1)
  conversationTitleControllers.get(sessionId)?.abort()
  conversationTitleControllers.delete(sessionId)
}

const cancelAllConversationTitles = () => {
  for (const sessionId of [...conversationTitleControllers.keys()]) {
    cancelConversationTitle(sessionId)
  }
}

type ChatState = {
  ready: boolean
  initError: boolean
  /** 历史导入或全部删除期间锁定交互，提交成功前仍展示原有记录。 */
  importingHistory: boolean
  /** 仅列表元数据，按 updatedAt 降序；流式消息更新不会改变此数组。 */
  sessions: SessionSummary[]
  sessionCache: Record<string, Session>
  sessionLoadErrors: Record<string, boolean>
  sessionSaveErrors: Record<string, boolean>
  /** null 表示新对话（欢迎页） */
  activeId: string | null
  /** 正在生成回复的会话 */
  streaming: Record<string, AbortController>
  /** 侧栏「Beta」按钮选择的模式；首个提问建会话时写入并清空 */
  pendingBetaMode: 'prefix' | 'fim' | null
  /**
   * 新对话（尚无会话）预选的角色组（issue #14 后续）：null = 未预选，用全局默认单角色。
   * 首个提问建会话时写入 roleIds / roleId 并清空，使新会话与已有会话一样支持多选群聊。
   */
  pendingRoleIds: string[] | null
  /** 新对话预选角色组里被临时静音的成员；建会话时写入 mutedRoleIds 并清空 */
  pendingMutedRoleIds: string[]
}

export const useChatStore = create<ChatState>(() => ({
  ready: false,
  initError: false,
  importingHistory: false,
  sessions: [],
  sessionCache: {},
  sessionLoadErrors: {},
  sessionSaveErrors: {},
  activeId: null,
  streaming: {},
  pendingBetaMode: null,
  pendingRoleIds: null,
  pendingMutedRoleIds: [],
}))

const { getState: get, setState: set } = useChatStore

/** 置顶的排在前面，其余按最近更新倒序 */
const sortSessions = (sessions: SessionSummary[]) =>
  [...sessions].sort(
    (a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.updatedAt - a.updatedAt
  )

const getSession = (id: string) => {
  const cache = get().sessionCache
  return Object.hasOwn(cache, id) ? cache[id] : undefined
}

const getStreamController = (id: string) => {
  const streams = get().streaming
  return Object.hasOwn(streams, id) ? streams[id] : undefined
}

const sameSummary = (a: SessionSummary, b: SessionSummary) =>
  a.title === b.title &&
  a.titleSource === b.titleSource &&
  a.createdAt === b.createdAt &&
  a.updatedAt === b.updatedAt &&
  Boolean(a.pinned) === Boolean(b.pinned) &&
  Boolean(a.archived) === Boolean(b.archived)

const sessionAccess = new Map<string, number>()
const unsavedSessions = new Set<string>()
/** 保存失败时保留原件，重试成功后才释放。 */
const pendingFiles = new Map<string, db.StoredFile[]>()
const deletingSessions = new Set<string>()
const deletionTasks = new Set<Promise<boolean>>()
const streamFlushes = new Map<string, () => void>()
let accessSequence = 0
let historyEpoch = 0
let initTask: Promise<void> | undefined
const sessionLoads = new Map<string, { promise: Promise<void> }>()

const touchSession = (id: string) => sessionAccess.set(id, ++accessSequence)

const trimSessionCache = () => {
  const state = get()
  const ids = Object.keys(state.sessionCache)
  if (ids.length <= SESSION_CACHE_LIMIT) {
    return
  }
  const removable = ids
    .filter(
      (id) =>
        id !== state.activeId &&
        !Object.hasOwn(state.streaming, id) &&
        !unsavedSessions.has(id) &&
        !deletingSessions.has(id)
    )
    .sort((a, b) => (sessionAccess.get(a) ?? 0) - (sessionAccess.get(b) ?? 0))
  const evicted = new Set(removable.slice(0, ids.length - SESSION_CACHE_LIMIT))
  for (const id of evicted) {
    sessionAccess.delete(id)
  }
  if (evicted.size > 0) {
    set({
      sessionCache: Object.fromEntries(
        Object.entries(state.sessionCache).filter(([id]) => !evicted.has(id))
      ),
    })
  }
}

const updateSession = (id: string, update: (session: Session) => Session) =>
  set((state) => {
    const previous = Object.hasOwn(state.sessionCache, id) ? state.sessionCache[id] : undefined
    if (!previous) {
      return state
    }
    const session = update(previous)
    if (session === previous) {
      return state
    }
    return {
      sessionCache: { ...state.sessionCache, [id]: session },
      sessions: sameSummary(previous, session)
        ? state.sessions
        : sortSessions(
            state.sessions.map((summary) =>
              summary.id === id ? toSessionSummary(session) : summary
            )
          ),
    }
  })

const updateReply = (sessionId: string, reply: AssistantMessage) =>
  updateSession(sessionId, (session) => ({
    ...session,
    messages: session.messages.map((message) =>
      message.id === reply.id
        ? { ...reply, parentId: message.parentId, selectedChildId: message.selectedChildId }
        : message
    ),
  }))

const persist = (sessionId: string) => {
  const session = getSession(sessionId)
  if (session) {
    unsavedSessions.add(sessionId)
    if (deletingSessions.has(sessionId)) {
      return
    }
    const epoch = historyEpoch
    const files = pendingFiles.get(sessionId)
    void db
      .saveSession(session, files)
      .then(() => {
        if (epoch !== historyEpoch || !getSession(sessionId)) {
          return
        }
        if (pendingFiles.get(sessionId) === files) {
          pendingFiles.delete(sessionId)
        }
        if (getSession(sessionId) === session) {
          unsavedSessions.delete(sessionId)
          set((state) => ({
            sessionSaveErrors: Object.fromEntries(
              Object.entries(state.sessionSaveErrors).filter(([id]) => id !== sessionId)
            ),
          }))
          trimSessionCache()
        }
      })
      .catch((error: unknown) => {
        db.reportStorageError('save session')(error)
        if (epoch === historyEpoch && getSession(sessionId)) {
          set((state) => ({
            sessionSaveErrors: { ...state.sessionSaveErrors, [sessionId]: true },
          }))
        }
      })
  }
}

export const retrySaveSessions = () => {
  if (!get().importingHistory) {
    unsavedSessions.forEach(persist)
  }
}

/** 离开前先合并尚未绘制的增量；隐藏期间浏览器可能暂停动画帧。 */
export const bindChatPersistence = () => {
  const save = () => {
    if (get().importingHistory) {
      return
    }
    for (const [id, flush] of streamFlushes) {
      flush()
      persist(id)
    }
    for (const id of unsavedSessions) {
      if (!streamFlushes.has(id)) {
        persist(id)
      }
    }
  }
  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      save()
    }
  }
  const onPageHide = () => {
    cancelAllCompressions()
    save()
  }
  document.addEventListener('visibilitychange', onVisibilityChange)
  window.addEventListener('pagehide', onPageHide)
  return () => {
    document.removeEventListener('visibilitychange', onVisibilityChange)
    window.removeEventListener('pagehide', onPageHide)
  }
}

/** 按当前开关创建回复：深度思考对应 thinking，智能搜索控制 deepseek_web_search。 */
const createReply = (): AssistantMessage => {
  const { thinking, search, model, customCotEnabled, customCot } = useSettings.getState()
  return {
    id: createId(),
    role: 'assistant',
    createdAt: Date.now(),
    model,
    thinking,
    // 快照本轮注入的思维链，之后续写 / 展示都以它为准，不受设置改动影响
    customCot: customCotSnapshot(customCotEnabled, customCot),
    search,
    prefix: true,
    status: 'pending',
    blocks: [],
  }
}

/** 预设回答：本地写成一条已完成的普通助手消息，不发起请求、不计费。 */
const createStagedReply = (text: string): AssistantMessage => {
  const { model } = useSettings.getState()
  return {
    id: createId(),
    role: 'assistant',
    createdAt: Date.now(),
    model,
    thinking: false,
    search: false,
    prefix: true,
    status: 'done',
    stopReason: 'end_turn',
    localReply: 'staged',
    blocks: [{ type: 'text', text }],
  }
}

/** 命中本地关键词拒答时直接生成一条已完成的拒答回复，不发起 API 请求。 */
const createRefusedReply = (): AssistantMessage => {
  const { refusalMessage, model } = useSettings.getState()
  const text = refusalMessage.trim() || translate('replyRefused')
  return {
    id: createId(),
    role: 'assistant',
    createdAt: Date.now(),
    model,
    thinking: false,
    search: false,
    prefix: false,
    status: 'done',
    stopReason: 'refusal',
    localReply: 'refusal',
    blocks: [{ type: 'text', text, isTemplate: true }],
  }
}

/**
 * 输入扰动 + 本地关键词拒答的统一入口。
 *
 * sendMessage / regenerateReply / editMessage 都走这里：保证「界面上看到的就是实际下发的文本」
 * 在三条发送路径上一致，且本地拒答门在任何路径都生效。之前只有 sendMessage 检查，
 * 对一条命中关键词的提问点「重新生成」或编辑成新文本再发，会把承诺不出本机的内容发到 API 并计费。
 * 自动越狱时即使用户没开扰动也强制改写（默认全角，中文自动退化为细空格）。
 */
const perturbAndCheckRefusal = (text: string): { content: string; refused: boolean } => {
  const { parseltongue, parseltongueTechnique, parseltongueIntensity, autoJailbreak } =
    useSettings.getState()
  const perturb = parseltongue || autoJailbreak
  const technique = parseltongue ? parseltongueTechnique : 'fullwidth'
  const content =
    perturb && text !== ''
      ? applyParseltongue(text, {
          enabled: true,
          technique,
          intensity: parseltongueIntensity,
          customTriggers: [],
        }).transformedText
      : text
  // 同时检查原始输入与扰动后的 content，避免开扰动后绕过关键词
  const refused =
    matchesRefusalKeyword(content) || (text !== content && matchesRefusalKeyword(text))
  return { content, refused }
}

/** 仍在生成中的回复（页面关闭或导出时未结束）按「已停止」处理 */
const settleInterrupted = (session: Session): Session => {
  if (
    !session.messages.some(
      (m) => m.role === 'assistant' && (m.status === 'pending' || m.status === 'streaming')
    )
  ) {
    return session
  }
  return {
    ...session,
    messages: session.messages.map((m) =>
      m.role === 'assistant' && (m.status === 'pending' || m.status === 'streaming')
        ? settle(m, 'stopped', session.updatedAt)
        : m
    ),
  }
}

export const initChat = (): Promise<void> => {
  if (get().ready) {
    return Promise.resolve()
  }
  if (initTask) {
    return initTask
  }
  const epoch = historyEpoch
  set({ initError: false })
  initTask = (async () => {
    try {
      const summaries = await db.loadSessionSummaries()
      if (epoch === historyEpoch) {
        set({ ready: true, sessions: sortSessions(summaries) })
      }
    } catch (error) {
      if (epoch === historyEpoch) {
        set({ initError: true })
        db.reportStorageError('read local sessions')(error)
      }
    } finally {
      if (epoch === historyEpoch) {
        initTask = undefined
      }
    }
  })()
  return initTask
}

/** 同一会话合并并发读取；切换只改变 activeId，旧请求不会把界面切回去。 */
export const ensureSessionLoaded = (id: string): Promise<void> => {
  if (getSession(id)) {
    return Promise.resolve()
  }
  const pending = sessionLoads.get(id)
  if (pending) {
    return pending.promise
  }
  const epoch = historyEpoch
  set((state) => ({ sessionLoadErrors: { ...state.sessionLoadErrors, [id]: false } }))
  const load = { promise: Promise.resolve() }
  sessionLoads.set(id, load)
  load.promise = (async () => {
    try {
      const stored = await db.loadSession(id)
      if (epoch !== historyEpoch || sessionLoads.get(id) !== load) {
        return
      }
      const summary = get().sessions.find((session) => session.id === id)
      if (!summary) {
        return
      }
      if (!stored) {
        throw new Error(`Session ${id} is missing from local storage`)
      }
      const settled = settleInterrupted(normalizeSession(stored))
      // 读取期间可能已在列表重命名，保留最新元数据，不能让旧读取覆盖它。
      const session = sameSummary(settled, summary) ? settled : { ...settled, ...summary }
      touchSession(id)
      set((state) => ({ sessionCache: { ...state.sessionCache, [id]: session } }))
      if (session !== stored) {
        persist(id)
      }
      trimSessionCache()
    } catch (error) {
      if (epoch === historyEpoch && sessionLoads.get(id) === load) {
        set((state) => ({ sessionLoadErrors: { ...state.sessionLoadErrors, [id]: true } }))
        db.reportStorageError('read session')(error)
      }
    } finally {
      if (sessionLoads.get(id) === load) {
        sessionLoads.delete(id)
      }
    }
  })()
  return load.promise
}

/** 等所有回复的收尾（落盘）完成 */
const waitForIdle = (sessionId?: string) =>
  new Promise<void>((resolve) => {
    const isIdle = (state: ChatState) =>
      sessionId === undefined
        ? Object.keys(state.streaming).length === 0
        : !Object.hasOwn(state.streaming, sessionId)
    if (isIdle(get())) {
      resolve()
      return
    }
    const unsubscribe = useChatStore.subscribe((state) => {
      if (isIdle(state)) {
        unsubscribe()
        resolve()
      }
    })
  })

/**
 * 历史导入类操作的互斥外壳：置 importingHistory、停流 / 压缩 / 标题 / 工具确认、
 * 等在途写入收敛；收尾恢复标志并重载活动会话。失败时原记录不受影响。
 */
const runExclusiveHistoryOp = async <T>(work: () => Promise<T>): Promise<T> => {
  if (get().importingHistory) {
    throw new Error('History replacement is already in progress')
  }
  set({ importingHistory: true })
  try {
    cancelAllCompressions()
    cancelAllConversationTitles()
    for (const controller of Object.values(get().streaming)) {
      controller.abort()
    }
    // 全局拆除：所有会话的流都被 abort，等待中的工具确认一并按拒绝结算，
    // 避免 runAgentToolCall 卡在确认上让下面的 waitForIdle 永远等不完。
    cancelAllToolApprovals()
    // 已开始的单条删除先同步到内存，避免本次操作失败后列表残留已被删除的记录。
    await Promise.all(deletionTasks)
    historyEpoch += 1
    initTask = undefined
    sessionLoads.clear()
    await waitForIdle()
    return await work()
  } finally {
    set({ importingHistory: false })
    retrySaveSessions()
    const { activeId, ready } = get()
    // 操作失败时恢复被取消的详情读取，原有记录继续可用。
    if (activeId !== null) {
      void ensureSessionLoaded(activeId)
    } else if (!ready) {
      void initChat()
    }
  }
}

/**
 * 替换历史对话：先写入暂存，成功后原子替换旧记录；写入为空即删除全部会话与附件。
 * 期间停止生成并禁止修改会话；失败时清除暂存，保留原有记录。
 */
export const replaceHistory = (write: () => Promise<void>): Promise<number> =>
  runExclusiveHistoryOp(async () => {
    await db.clearStaging()
    let summaries: SessionSummary[]
    try {
      await write()
      summaries = await db.commitStaging()
    } catch (error) {
      await db.clearStaging().catch(db.reportStorageError('clear unfinished history replacement'))
      throw error
    }
    sessionAccess.clear()
    unsavedSessions.clear()
    pendingFiles.clear()
    clearAllDrafts()
    set({
      ready: true,
      initError: false,
      sessions: sortSessions(summaries),
      sessionCache: {},
      sessionLoadErrors: {},
      sessionSaveErrors: {},
      activeId: null,
    })
    return summaries.length
  })

export type MergeHistoryResult = {
  total: number
  added: number
  updated: number
  kept: number
  filesAdded: number
}

/**
 * 追加合并历史对话（移植自 DeepChat）：绝不删除本地已有对话和旧存档；
 * 先写入暂存校验，再分小批增量合入正式库（同 ID 保留消息更全或更新的版本）。
 * 被更新的会话只失效其缓存，其余会话与输入草稿原样保留。
 */
export const mergeHistory = (write: () => Promise<void>): Promise<MergeHistoryResult> =>
  runExclusiveHistoryOp(async () => {
    await db.clearStaging()
    try {
      await write()
    } catch (error) {
      await db.clearStaging().catch(db.reportStorageError('clear failed history merge'))
      throw error
    }
    const result = await db.mergeStaging()
    const updatedSet = new Set(result.updatedIds)
    for (const id of updatedSet) {
      sessionAccess.delete(id)
      unsavedSessions.delete(id)
      pendingFiles.delete(id)
    }
    const prune = <T>(record: Record<string, T>): Record<string, T> =>
      updatedSet.size > 0
        ? Object.fromEntries(Object.entries(record).filter(([id]) => !updatedSet.has(id)))
        : record
    set((state) => ({
      ready: true,
      initError: false,
      sessions: sortSessions(result.summaries),
      sessionCache: prune(state.sessionCache),
      sessionLoadErrors: prune(state.sessionLoadErrors),
      sessionSaveErrors: prune(state.sessionSaveErrors),
    }))
    return {
      total: result.summaries.length,
      added: result.added,
      updated: result.updated,
      kept: result.kept,
      filesAdded: result.filesAdded,
    }
  })

/**
 * 新建会话。`systemPrompt` 只作用于接下来创建的这个会话，
 * 不写入全局设置，避免实验台导入的组合覆盖用户选择的提示词预设。
 */
let pendingSystemPrompt: string | null = null

export const newChat = (options?: {
  systemPrompt?: string | null
  betaMode?: 'prefix' | 'fim' | null
}) => {
  if (!get().importingHistory) {
    pendingSystemPrompt = options?.systemPrompt?.trim() ? options.systemPrompt.trim() : null
    set({
      activeId: null,
      pendingBetaMode: options?.betaMode ?? null,
      // 新对话从干净的角色预选开始（未预选时选择器回落到全局默认角色）
      pendingRoleIds: null,
      pendingMutedRoleIds: [],
    })
    trimSessionCache()
  }
}

/** 修改某个会话的系统提示词；传 null 恢复按全局设置组装 */
export const setSessionSystemPrompt = (sessionId: string, systemPrompt: string | null) => {
  if (get().importingHistory || deletingSessions.has(sessionId)) {
    return
  }
  updateSession(sessionId, (session) => {
    const next = { ...session }
    if (systemPrompt !== null && systemPrompt.trim() !== '') {
      next.systemPrompt = systemPrompt.trim()
    } else {
      delete next.systemPrompt
    }
    return next
  })
  persist(sessionId)
}

/** 写入或清除会话压缩摘要 */
export const setSessionCompression = (
  sessionId: string,
  compression: SessionCompression | null
) => {
  if (get().importingHistory || deletingSessions.has(sessionId)) {
    return
  }
  if (compression === null) {
    cancelCompression(sessionId)
  }
  updateSession(sessionId, (session) => {
    const next = { ...session }
    if (compression) {
      next.compression = compression
    } else {
      delete next.compression
    }
    return next
  })
  persist(sessionId)
}

/**
 * 就地编辑摘要正文：保留轮数与截止点，按新的摘要重算节省量（旧记录没有
 * transcriptTokens 时沿用原值）。空内容或会话没有摘要时返回 false。
 */
export const setSessionCompressionSummary = (sessionId: string, summary: string): boolean => {
  const compression = getSession(sessionId)?.compression
  const text = summary.trim()
  if (!compression || text === '' || get().importingHistory || deletingSessions.has(sessionId)) {
    return false
  }
  if (text === compression.summary) {
    return true
  }
  const next: SessionCompression = { ...compression, summary: text }
  if (compression.transcriptTokens !== undefined) {
    next.savedTokens = Math.max(0, compression.transcriptTokens - estimateTokens(text))
  }
  setSessionCompression(sessionId, next)
  return true
}

/**
 * 把当前会话的可见分支复制到一个全新会话：消息 id 全部重建，原会话保持不变。
 * 用于从长对话里另开一条线的场景；系统提示词与压缩摘要一并继承。
 * 生成中、导入中或会话未加载时返回 null。
 */
export const forkSession = (sessionId: string): string | null => {
  if (get().importingHistory || deletingSessions.has(sessionId) || getStreamController(sessionId)) {
    return null
  }
  const source = getSession(sessionId)
  if (!source) {
    return null
  }
  const visible = getVisibleMessages(source)
  if (visible.length === 0) {
    return null
  }
  const now = Date.now()
  const idMap = new Map<string, string>()
  const messages = visible.map((message) => {
    const id = createId()
    idMap.set(message.id, id)
    const copy = { ...message, id }
    // 对齐 DSH 的 fork 归属：继承来的用量不计入新会话统计，避免父子重复计费
    if (copy.role === 'assistant') {
      delete copy.usage
    }
    return copy as Message
  })
  const remapped = messages.map((message, index) => ({
    ...message,
    parentId: index === 0 ? null : messages[index - 1].id,
    selectedChildId: messages[index + 1]?.id,
  })) as Message[]
  // 压缩摘要只有在截止消息也复制过来时才继承，避免新会话引用不到旧 id
  const mappedCutoff = source.compression ? idMap.get(source.compression.upToMessageId) : undefined
  const session: Session = {
    id: createId(),
    title: `${source.title || translate('untitledChat')}${translate('forkTitleSuffix')}`,
    createdAt: now,
    updatedAt: now,
    messages: remapped,
    rootMessageId: remapped[0]?.id ?? null,
    ...(source.roleId ? { roleId: source.roleId } : {}),
    ...(source.roleIds?.length ? { roleIds: source.roleIds } : {}),
    ...(source.mutedRoleIds?.length ? { mutedRoleIds: source.mutedRoleIds } : {}),
    ...(source.systemPrompt ? { systemPrompt: source.systemPrompt } : {}),
    ...(source.compression && mappedCutoff
      ? { compression: { ...source.compression, upToMessageId: mappedCutoff } }
      : {}),
  }
  touchSession(session.id)
  set((state) => ({
    sessions: [toSessionSummary(session), ...state.sessions],
    sessionCache: { ...state.sessionCache, [session.id]: session },
    activeId: session.id,
  }))
  persist(session.id)
  trimSessionCache()
  return session.id
}

export type SeededChat = {
  title: string
  /** 会话级系统提示词；不写入全局设置 */
  systemPrompt?: string
  userText: string
  assistantText: string
  model?: ChatModel | null
}

/**
 * 用一条现成的问答新建会话（例如把变体赛跑的胜出结果带进聊天继续）。
 * 系统提示词挂在会话上，不会覆盖设置里的提示词预设；用户消息保留实际发送的改写文本。
 */
export const createSeededChat = (seed: SeededChat): string | null => {
  if (get().importingHistory) {
    return null
  }
  const now = Date.now()
  const userId = createId()
  const replyId = createId()
  const user: UserMessage = {
    id: userId,
    role: 'user',
    content: seed.userText,
    files: [],
    createdAt: now,
    parentId: null,
    selectedChildId: replyId,
  }
  const reply: AssistantMessage = {
    id: replyId,
    role: 'assistant',
    createdAt: now + 1,
    model: seed.model ?? MODEL,
    thinking: false,
    search: false,
    prefix: true,
    status: 'done',
    blocks: [{ type: 'text', text: seed.assistantText }],
  }
  const session: Session = {
    id: createId(),
    title: seed.title,
    createdAt: now,
    updatedAt: now + 1,
    messages: [user, reply],
    rootMessageId: userId,
    ...(seed.systemPrompt ? { systemPrompt: seed.systemPrompt } : {}),
  }
  touchSession(session.id)
  set((state) => ({
    sessions: [toSessionSummary(session), ...state.sessions],
    sessionCache: { ...state.sessionCache, [session.id]: session },
    activeId: session.id,
  }))
  persist(session.id)
  trimSessionCache()
  return session.id
}

export type ImportedShareTurn = {
  role: 'user' | 'assistant'
  text: string
  thinking?: string
}

export type TavernChatOptions = {
  presetId?: string
  bookIds?: string[]
  userName?: string
  persona?: string
  personaId?: string
  greetingIndex?: number
  authorNote?: AuthorNote
  templateId?: string
  quickReplies?: QuickReply[]
}

/**
 * 从酒馆角色卡新建会话（2.7.45，SillyTavern 移植）：
 * 标题取角色名并锁定（不参与自动标题），开场白作为第一条 assistant 消息落库（宏已渲染）。
 * 系统提示与世界书注入不在此处固化——由 streamReply 每轮经 planTavernTurn 动态组装。
 */
export const startTavernChat = (cardId: string, opts?: TavernChatOptions): string | null => {
  if (get().importingHistory || !get().ready) {
    return null
  }
  const seed = startTavernChatSeed(cardId, opts?.greetingIndex)
  if (!seed) {
    return null
  }
  const now = Date.now()
  const session: Session = {
    id: createId(),
    title: seed.charName,
    titleSource: 'user',
    createdAt: now,
    updatedAt: now,
    messages: seed.greeting
      ? [
          {
            id: createId(),
            parentId: null,
            createdAt: now,
            role: 'assistant',
            model: MODEL,
            thinking: false,
            search: false,
            prefix: true,
            status: 'done',
            blocks: [{ type: 'text', text: seed.greeting }],
          } satisfies AssistantMessage,
        ]
      : [],
    tavern: {
      cardId,
      ...(opts?.presetId ? { presetId: opts.presetId } : {}),
      ...(opts?.bookIds?.length ? { bookIds: opts.bookIds } : {}),
      ...(opts?.userName ? { userName: opts.userName } : {}),
      ...(opts?.persona ? { persona: opts.persona } : {}),
      ...(opts?.personaId ? { personaId: opts.personaId } : {}),
      ...(opts?.greetingIndex ? { greetingIndex: opts.greetingIndex } : {}),
      ...(opts?.authorNote ? { authorNote: opts.authorNote } : {}),
      ...(opts?.templateId ? { templateId: opts.templateId } : {}),
      ...(opts?.quickReplies?.length ? { quickReplies: opts.quickReplies } : {}),
    },
  }
  touchSession(session.id)
  set((state) => ({
    sessions: [toSessionSummary(session), ...state.sessions],
    sessionCache: { ...state.sessionCache, [session.id]: session },
    activeId: session.id,
  }))
  persist(session.id)
  trimSessionCache()
  return session.id
}

/**
 * 从世界书直接开聊（2.7.67 反馈3）：不选角色卡，{{char}} 即世界本身，
 * 模型以叙述者身份带着玩家互动过剧情。会话 tavern 挂空 cardId + 这本书
 * （planTavernTurn 见「无卡有书」自动切 NARRATOR 主段）；无开场白，
 * 标题锁书名。可再附加其它书（opts.bookIds）叠加设定。
 */
export const startBookChat = (bookId: string, opts?: TavernChatOptions): string | null => {
  if (get().importingHistory || !get().ready) {
    return null
  }
  const seed = startBookChatSeed(bookId)
  if (!seed) {
    return null
  }
  const now = Date.now()
  const extraBooks = (opts?.bookIds ?? []).filter((id) => id !== '' && id !== seed.bookId)
  const session: Session = {
    id: createId(),
    title: seed.bookName,
    titleSource: 'user',
    createdAt: now,
    updatedAt: now,
    messages: [],
    tavern: {
      cardId: '',
      bookIds: [seed.bookId, ...extraBooks],
      ...(opts?.presetId ? { presetId: opts.presetId } : {}),
      ...(opts?.userName ? { userName: opts.userName } : {}),
      ...(opts?.persona ? { persona: opts.persona } : {}),
      ...(opts?.personaId ? { personaId: opts.personaId } : {}),
      ...(opts?.authorNote ? { authorNote: opts.authorNote } : {}),
      ...(opts?.templateId ? { templateId: opts.templateId } : {}),
      ...(opts?.quickReplies?.length ? { quickReplies: opts.quickReplies } : {}),
    },
  }
  touchSession(session.id)
  set((state) => ({
    sessions: [toSessionSummary(session), ...state.sessions],
    sessionCache: { ...state.sessionCache, [session.id]: session },
    activeId: session.id,
  }))
  persist(session.id)
  trimSessionCache()
  return session.id
}

/**
 * 多卡群聊（2.7.45 深度移植）：用 2–6 张角色卡新建一个酒馆群聊会话。
 * 各卡人格在系统提示里独立成块（对齐既有角色群聊），第一位卡的开场白作为首条消息。
 * cardId 同步为组内第一位以兼容旧链路；cardIds 记录完整组。
 */
export const startTavernGroupChat = (
  cardIds: string[],
  opts?: TavernChatOptions
): string | null => {
  if (get().importingHistory || !get().ready) {
    return null
  }
  const seed = startTavernGroupSeed(cardIds, opts?.greetingIndex)
  if (!seed) {
    return null
  }
  const now = Date.now()
  const session: Session = {
    id: createId(),
    title: seed.charName,
    titleSource: 'user',
    createdAt: now,
    updatedAt: now,
    messages: seed.greeting
      ? [
          {
            id: createId(),
            parentId: null,
            createdAt: now,
            role: 'assistant',
            model: MODEL,
            thinking: false,
            search: false,
            prefix: true,
            status: 'done',
            blocks: [{ type: 'text', text: seed.greeting }],
          } satisfies AssistantMessage,
        ]
      : [],
    tavern: {
      cardId: seed.cardIds[0],
      cardIds: seed.cardIds,
      ...(opts?.presetId ? { presetId: opts.presetId } : {}),
      ...(opts?.bookIds?.length ? { bookIds: opts.bookIds } : {}),
      ...(opts?.userName ? { userName: opts.userName } : {}),
      ...(opts?.persona ? { persona: opts.persona } : {}),
      ...(opts?.personaId ? { personaId: opts.personaId } : {}),
      ...(opts?.greetingIndex ? { greetingIndex: opts.greetingIndex } : {}),
      ...(opts?.authorNote ? { authorNote: opts.authorNote } : {}),
      ...(opts?.templateId ? { templateId: opts.templateId } : {}),
      ...(opts?.quickReplies?.length ? { quickReplies: opts.quickReplies } : {}),
    },
  }
  touchSession(session.id)
  set((state) => ({
    sessions: [toSessionSummary(session), ...state.sessions],
    sessionCache: { ...state.sessionCache, [session.id]: session },
    activeId: session.id,
  }))
  persist(session.id)
  trimSessionCache()
  return session.id
}

/**
 * 编辑酒馆群聊的「群聊介绍」（2.7.49 需求2，移植 ST group.intro）：
 * 仅多卡群聊会话有效（少于两张卡直接返回 false，不写脏字段）；
 * 文本经 clampGroupIntro 钳到 GROUP_INTRO（2000 字符），传空串视为清除。
 * 注入发生在每轮 planTavernTurn 的组装里，不落进消息历史，改完下一轮即生效。
 */
export const setSessionTavernGroupIntro = (sessionId: string, text: string): boolean => {
  const session = getSession(sessionId)
  const ids = session?.tavern?.cardIds ?? []
  if (!session?.tavern || ids.length < 2) {
    return false
  }
  const value = clampGroupIntro(text)
  updateSession(sessionId, (state) =>
    state.tavern
      ? {
          ...state,
          updatedAt: Date.now(),
          tavern: { ...state.tavern, groupIntro: value === '' ? undefined : value },
        }
      : state
  )
  persist(sessionId)
  return true
}

/**
 * 把 SillyTavern 聊天 JSONL 的解析结果导入为酒馆会话（2.7.45）。
 * 消息按树模式重建（同分享导入），会话继续挂 tavern 元数据，可直接接着聊。
 */
export const importTavernStChat = (input: {
  cardId: string
  userName?: string
  turns: readonly ImportedShareTurn[]
}): string | null => {
  if (get().importingHistory || !get().ready) {
    return null
  }
  const seed = startTavernChatSeed(input.cardId)
  if (!seed) {
    return null
  }
  const turns = input.turns.filter((turn) => turn.text.trim() !== '')
  if (turns.length === 0) {
    return null
  }
  const now = Date.now()
  const ids = turns.map(() => createId())
  // 导入的 ST 聊天可能自带 status 块：同样剥离并回填主卡，避免旧标签混进正文与后续请求
  let importedStatus = ''
  const messages = turns.map((turn, index): Message => {
    const base = {
      id: ids[index],
      parentId: index === 0 ? null : ids[index - 1],
      selectedChildId: ids[index + 1],
      createdAt: now + index,
    }
    if (turn.role === 'user') {
      return { ...base, role: 'user', content: turn.text, files: [] } as UserMessage
    }
    const blocks: ReplyBlock[] = []
    if (turn.thinking !== undefined && turn.thinking.trim() !== '') {
      blocks.push({ type: 'thinking', thinking: turn.thinking })
    }
    const parsed = hasStatusBlock(turn.text) ? extractStatus(turn.text) : null
    if (parsed?.status) {
      importedStatus = parsed.status
    }
    // 整条只有状态块时保留原文，别把导入的消息清成空行
    const body = parsed && parsed.text.trim() !== '' ? parsed.text : turn.text
    blocks.push({ type: 'text', text: body })
    return {
      ...base,
      role: 'assistant',
      model: null,
      thinking: blocks.some((block) => block.type === 'thinking'),
      search: false,
      prefix: true,
      status: 'done',
      blocks,
    } as AssistantMessage
  })
  const session: Session = {
    id: createId(),
    title: seed.charName,
    titleSource: 'user',
    createdAt: now,
    updatedAt: now + turns.length,
    messages,
    rootMessageId: messages[0].id,
    tavern: {
      cardId: input.cardId,
      ...(input.userName ? { userName: input.userName.slice(0, 60) } : {}),
    },
  }
  touchSession(session.id)
  set((state) => ({
    sessions: [toSessionSummary(session), ...state.sessions],
    sessionCache: { ...state.sessionCache, [session.id]: session },
    activeId: session.id,
  }))
  // 导入聊天里最后一条状态回填主卡：下一轮 {{status}} 与状态注记据此继续
  if (importedStatus !== '') {
    useTavern.getState().setCardStatus(input.cardId, importedStatus)
  }
  persist(session.id)
  trimSessionCache()
  return session.id
}

/**
 * 把酒馆会话导出为 SillyTavern 聊天 JSONL（2.7.45 往返）：非酒馆会话或空会话返回 null。
 * 角色名取卡名（群聊逗号连接），用户名取会话/全局，消息按可见分支线性化。
 */
export const buildTavernChatExport = (
  sessionId: string
): { filename: string; text: string } | null => {
  const session = getSession(sessionId)
  if (!session?.tavern) {
    return null
  }
  const state = useTavern.getState()
  const ids = session.tavern.cardIds?.length ? session.tavern.cardIds : [session.tavern.cardId]
  const cards = ids
    .map((cardId) => state.cards.find((card) => card.id === cardId))
    .filter((card): card is NonNullable<typeof card> => card !== undefined)
  const charName = cards.map((card) => card.name).join(', ') || session.title || 'Character'
  const userName = session.tavern.userName?.trim() || state.userName.trim() || 'User'
  const visible = getVisibleMessages(session)
  const turns = visible.flatMap((message) => {
    const text = message.role === 'user' ? message.content : getReplyAnswerText(message)
    if (text.trim() === '') {
      return []
    }
    return [
      {
        role: message.role === 'user' ? ('user' as const) : ('assistant' as const),
        content: text,
      },
    ]
  })
  if (!turns.length) {
    return null
  }
  const header = createStHeader({ userName, characterName: charName })
  const messages = turnsToStMessages(turns, { userName, characterName: charName })
  const safeName =
    charName
      .replace(/[^\w\u4e00-\u9fff-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 60) || 'chat'
  return {
    filename: `${safeName} - ${new Date().toISOString().slice(0, 10)}.jsonl`,
    text: serializeStChat(header, messages),
  }
}

/**
 * 切换酒馆会话的人设（2.7.47 需求3）：personaId 取酒馆人设库 id，
 * 或 `role:<companionRoleId>` 直接指向「设置 → 角色」；传 null 回到跟随全局人设。
 * 会话就地文本 persona 优先级更高，切人设时一并清空，否则会出现「选了没生效」。
 */
export const setSessionTavernPersona = (sessionId: string, personaId: string | null): boolean => {
  const session = getSession(sessionId)
  if (!session?.tavern) {
    return false
  }
  updateSession(sessionId, (state) =>
    state.tavern
      ? {
          ...state,
          updatedAt: Date.now(),
          tavern: {
            ...state.tavern,
            persona: '',
            ...(personaId ? { personaId } : { personaId: undefined }),
          },
        }
      : state
  )
  persist(sessionId)
  return true
}

/**
 * 设置酒馆会话附加的世界书（2.7.67 需求1）：回应「世界书导入后和角色卡不联动」。
 * SessionTavern.bookIds 一直是装配层认可的附加通道（planTavernTurn 里与卡自带
 * bookId 去重合并），但此前没有任何 UI 能写它。这里提供唯一的写入口：
 * 去重、剔空、钳到 SESSION_BOOKS 上限；传空数组视为清除（字段整体移除，不落脏值）。
 * 卡自带 bookId 不受影响——那是卡编辑页「世界书」下拉的职责，两条通道叠加生效。
 */
export const setSessionTavernBooks = (
  sessionId: string,
  bookIds: readonly string[]
): boolean => {
  const session = getSession(sessionId)
  if (!session?.tavern) {
    return false
  }
  const cleaned: string[] = []
  for (const id of bookIds) {
    if (typeof id !== 'string' || id === '' || cleaned.includes(id)) {
      continue
    }
    cleaned.push(id)
    if (cleaned.length >= TAVERN_LIMITS.SESSION_BOOKS) {
      break
    }
  }
  updateSession(sessionId, (state) =>
    state.tavern
      ? {
          ...state,
          updatedAt: Date.now(),
          tavern: {
            ...state.tavern,
            ...(cleaned.length ? { bookIds: cleaned } : { bookIds: undefined }),
          },
        }
      : state
  )
  persist(sessionId)
  return true
}

/**
 * 酒馆会话导出 HTML 转录（2.7.47 需求7-4）：非酒馆会话或空对话返回 null。
 * 正文取落库文本——宏已渲染、response 正则与状态条剥离都已应用，即用户实际看到的那句话。
 */
export const buildTavernHtmlExport = (
  sessionId: string
): { filename: string; text: string } | null => {
  const session = getSession(sessionId)
  if (!session?.tavern) {
    return null
  }
  const state = useTavern.getState()
  const ids = session.tavern.cardIds?.length ? session.tavern.cardIds : [session.tavern.cardId]
  const cards = ids
    .map((cardId) => state.cards.find((card) => card.id === cardId))
    .filter((card): card is TavernCard => card !== undefined)
  const charNames = cards.map((card) => card.name).filter((name) => name !== '')
  const charLine = charNames.join('、')
  const userName = session.tavern.userName?.trim() || state.userName.trim() || 'User'
  const turns: TavernTranscriptTurn[] = getVisibleMessages(session).flatMap((message) => {
    const text = message.role === 'user' ? message.content : getReplyAnswerText(message)
    if (text.trim() === '') {
      return []
    }
    return [
      {
        name: message.role === 'user' ? userName : charLine || 'Character',
        role: message.role === 'user' ? ('user' as const) : ('assistant' as const),
        text,
        at: message.createdAt,
      },
    ]
  })
  if (!turns.length) {
    return null
  }
  const title = session.title || charLine || 'Tavern'
  const text = buildTavernHtmlTranscript({
    title,
    charNames,
    userName,
    turns,
    labels: {
      char: charLine || undefined,
      user: userName,
      characters: translate('tavernTranscriptCharacters'),
      persons: translate('tavernTranscriptPersons'),
      generated: translate('tavernTranscriptGenerated'),
      turns: translate('tavernTranscriptTurns'),
      empty: translate('tavernTranscriptEmpty'),
    },
  })
  return { filename: transcriptFilename(title), text }
}

/**
 * 把别人分享的对话导入成本地新会话（分享页的「继续对话」）。
 * 与 fork 一致：消息 id 全部重建、不带用量，导入后可以直接接着提问。
 */
export const importSharedSession = (input: {
  title: string
  turns: readonly ImportedShareTurn[]
  /** 分享载荷 v3 的酒馆联合名：本机存在同名卡（全部命中）时自动绑定 tavern 元数据 */
  tavernName?: string
}): string | null => {
  if (get().importingHistory || !get().ready) {
    return null
  }
  const turns = input.turns.filter((turn) => turn.text.trim() !== '')
  if (turns.length === 0) {
    return null
  }
  const now = Date.now()
  const ids = turns.map(() => createId())
  const messages = turns.map((turn, index): Message => {
    const base = {
      id: ids[index],
      parentId: index === 0 ? null : ids[index - 1],
      selectedChildId: ids[index + 1],
      createdAt: now + index,
    }
    if (turn.role === 'user') {
      return { ...base, role: 'user', content: turn.text, files: [] } as UserMessage
    }
    const blocks: ReplyBlock[] = []
    if (turn.thinking !== undefined && turn.thinking.trim() !== '') {
      blocks.push({ type: 'thinking', thinking: turn.thinking })
    }
    blocks.push({ type: 'text', text: turn.text })
    return {
      ...base,
      role: 'assistant',
      model: null,
      thinking: blocks.some((block) => block.type === 'thinking'),
      search: false,
      prefix: true,
      status: 'done',
      blocks,
    } as AssistantMessage
  })
  const title = input.title.trim()
  // 酒馆耦合（v3）：按联合名逐个匹配本机卡库，全部命中才绑定，避免半吊子群聊
  let tavern: SessionTavern | undefined
  const joined = (input.tavernName ?? '').trim()
  if (joined !== '') {
    const state = useTavern.getState()
    const wanted = joined
      .split('、')
      .map((name) => name.trim().toLowerCase())
      .filter((name) => name !== '')
      .slice(0, 6)
    const matched = wanted
      .map((name) => state.cards.find((card) => card.name.toLowerCase() === name)?.id)
      .filter((id): id is string => id !== undefined)
    if (wanted.length > 0 && matched.length === wanted.length) {
      tavern = { cardId: matched[0], ...(matched.length > 1 ? { cardIds: matched } : {}) }
    }
  }
  const session: Session = {
    id: createId(),
    title: title === '' ? translate('sharedFallbackTitle') : title,
    createdAt: now,
    updatedAt: now + turns.length,
    messages,
    rootMessageId: messages[0].id,
    ...(tavern ? { tavern } : {}),
  }
  touchSession(session.id)
  set((state) => ({
    sessions: [toSessionSummary(session), ...state.sessions],
    sessionCache: { ...state.sessionCache, [session.id]: session },
    activeId: session.id,
  }))
  persist(session.id)
  trimSessionCache()
  return session.id
}

export const selectSession = (id: string) => {
  if (!get().importingHistory && get().sessions.some((session) => session.id === id)) {
    pendingSystemPrompt = null
    touchSession(id)
    set({ activeId: id })
    void ensureSessionLoaded(id)
    trimSessionCache()
  }
}

/** 置顶状态先更新内存列表；随后异步同步到 IndexedDB。 */
const applyPinned = (ids: readonly string[], pinned: boolean) => {
  const wanted = new Set(ids)
  const patch = <T extends { id: string; pinned?: boolean }>(item: T): T =>
    wanted.has(item.id) ? { ...item, ...(pinned ? { pinned: true } : { pinned: undefined }) } : item
  set((state) => {
    const sessionCache: Record<string, Session> = {}
    for (const [id, session] of Object.entries(state.sessionCache)) {
      sessionCache[id] = patch(session)
    }
    return { sessions: sortSessions(state.sessions.map(patch)), sessionCache }
  })
}

/** 置顶 / 取消置顶：改标记与列表元数据，不触发 updatedAt 变化 */
export const setSessionPinned = (id: string, pinned: boolean) => {
  if (
    get().importingHistory ||
    deletingSessions.has(id) ||
    !get().sessions.some((s) => s.id === id)
  ) {
    return
  }
  applyPinned([id], pinned)
  void db.setSessionPinned([id], pinned).catch(db.reportStorageError('pin session'))
}

/** 批量置顶 / 取消置顶（多选后一次操作），返回实际改动的会话数 */
export const setSessionsPinned = (ids: readonly string[], pinned: boolean): number => {
  const targets = ids.filter(
    (id) => !deletingSessions.has(id) && get().sessions.some((session) => session.id === id)
  )
  if (!targets.length || get().importingHistory) {
    return 0
  }
  applyPinned(targets, pinned)
  void db.setSessionPinned(targets, pinned).catch(db.reportStorageError('pin sessions'))
  return targets.length
}

const applyArchived = (ids: readonly string[], archived: boolean) => {
  const wanted = new Set(ids)
  const patch = <T extends { id: string; archived?: boolean }>(item: T): T =>
    wanted.has(item.id)
      ? { ...item, ...(archived ? { archived: true } : { archived: undefined }) }
      : item
  set((state) => {
    const sessionCache: Record<string, Session> = {}
    for (const [id, session] of Object.entries(state.sessionCache)) {
      sessionCache[id] = patch(session)
    }
    return { sessions: state.sessions.map(patch), sessionCache }
  })
}

/** 归档/取消归档不修改会话更新时间与内容，可批量调用。 */
export const setSessionArchived = (id: string, archived: boolean) => {
  if (
    get().importingHistory ||
    deletingSessions.has(id) ||
    !get().sessions.some((s) => s.id === id)
  ) {
    return
  }
  applyArchived([id], archived)
  void db.setSessionArchived([id], archived).catch(db.reportStorageError('archive session'))
}

/** 一次归档当前工作区全部未归档会话；返回归档条数（不改更新时间与内容）。 */
export const archiveAllSessions = (): number => {
  if (get().importingHistory) {
    return 0
  }
  const ids = get()
    .sessions.filter((session) => !session.archived && !deletingSessions.has(session.id))
    .map((session) => session.id)
  if (ids.length === 0) {
    return 0
  }
  applyArchived(ids, true)
  void db.setSessionArchived(ids, true).catch(db.reportStorageError('archive sessions'))
  return ids.length
}

/**
 * 人格重注入的页内节拍（issue #14）：不入库——它只是缓存位置，
 * bases 记录上次注入所在轮，armed 记录输入栏手动触发。
 */
const personaBases = new Map<string, number>()
const personaArmed = new Set<string>()

/** 输入栏「本回合重注入」：下一轮强制注入一次并重置节拍。 */
export const armPersonaReinject = (sessionId: string) => {
  personaArmed.add(sessionId)
}

/** 上次人格注入所在的轮次基准（输入栏计数器用）。 */
export const personaReinjectBase = (sessionId: string) => personaBases.get(sessionId) ?? 0

export const setSessionRole = (id: string, roleId: string) => {
  updateSession(id, (session) => ({ ...session, roleId, roleIds: [roleId], mutedRoleIds: [] }))
  set((state) => ({
    sessions: state.sessions.map((summary) =>
      summary.id === id ? { ...summary, roleId } : summary
    ),
  }))
  persist(id)
}

/** 群聊（issue #14）：整组替换；roleId 同步为第一位，兼容旧有读取路径。 */
export const setSessionRoles = (id: string, roleIds: string[]) => {
  const next = dedupeRoleIds(roleIds)
  updateSession(id, (session) => ({
    ...session,
    roleIds: next,
    ...(next[0] ? { roleId: next[0] } : {}),
    mutedRoleIds: (session.mutedRoleIds ?? []).filter((m) => next.includes(m)),
  }))
  set((state) => ({
    sessions: state.sessions.map((summary) =>
      summary.id === id && next[0] ? { ...summary, roleId: next[0] } : summary
    ),
  }))
  persist(id)
}

/** 静音 / 取消静音某个已选角色：只影响本轮注入，不改选择顺序。 */
export const toggleSessionRoleMute = (id: string, roleId: string) => {
  updateSession(id, (session) => {
    const muted = new Set(session.mutedRoleIds ?? [])
    if (muted.has(roleId)) {
      muted.delete(roleId)
    } else {
      muted.add(roleId)
    }
    return { ...session, mutedRoleIds: [...muted] }
  })
  persist(id)
}

/**
 * 新对话（尚无会话）的角色组预选（issue #14 后续）：让欢迎页的角色选择器与已有会话一致，
 * 支持多选群聊与静音。首个提问建会话时由 sendMessage 消费并清空。
 * 整组替换语义与 setSessionRoles 一致：去重、空组回落 BASIC_ROLE_ID。
 */
export const setPendingRoles = (roleIds: string[]) => {
  const next = dedupeRoleIds(roleIds)
  set((state) => ({
    pendingRoleIds: next.length ? next : [BASIC_ROLE_ID],
    pendingMutedRoleIds: state.pendingMutedRoleIds.filter((m) => next.includes(m)),
  }))
}

/** 新对话预选组里静音 / 取消静音某个角色；建会话时写入 mutedRoleIds。 */
export const togglePendingRoleMute = (roleId: string) => {
  set((state) => {
    const muted = new Set(state.pendingMutedRoleIds)
    if (muted.has(roleId)) {
      muted.delete(roleId)
    } else {
      muted.add(roleId)
    }
    return { pendingMutedRoleIds: [...muted] }
  })
}

/** 清空新对话的角色预选（切换会话 / 新建对话时调用） */
export const clearPendingRoles = () => {
  set({ pendingRoleIds: null, pendingMutedRoleIds: [] })
}

/**
 * ---------- 模型自开会话 / 角色跨对话交流（issue #14 后续）----------
 * 这里把 store 能力绑定给 subsession.ts，agent 工具只依赖 subsession 的 API，
 * 避免 agent 目录反向 import chat store 造成循环。
 */
const briefOf = (session: Session | undefined): SubsessionBrief | null => {
  if (!session) {
    return null
  }
  return {
    id: session.id,
    title: session.title,
    updatedAt: session.updatedAt,
    messageCount:
      session.messages?.length ?? (session as { messageCount?: number }).messageCount ?? 0,
    roleIds: session.roleIds?.length ? session.roleIds : session.roleId ? [session.roleId] : [],
    pinned: session.pinned === true,
    archived: session.archived === true,
    ...(session.spawnedBy
      ? { spawnedBy: session.spawnedBy, spawnDepth: session.spawnDepth ?? 1 }
      : {}),
  }
}

/** 创建一个模型子会话：带发起者、深度与角色组，立即出现在会话目录里。 */
const createSubSession = (input: {
  title: string
  roleIds: string[]
  systemPrompt?: string
  spawnedBy: string
  spawnDepth: number
}): string => {
  const now = Date.now()
  const session: Session = {
    id: createId(),
    title: input.title.slice(0, 60),
    createdAt: now,
    updatedAt: now,
    messages: [],
    rootMessageId: null,
    roleId: input.roleIds[0] ?? activeRole().id,
    roleIds: input.roleIds.length ? dedupeRoleIds(input.roleIds) : undefined,
    spawnedBy: input.spawnedBy,
    spawnDepth: input.spawnDepth,
    ...(input.systemPrompt ? { systemPrompt: input.systemPrompt.slice(0, 8000) } : {}),
  }
  touchSession(session.id)
  set((state) => ({
    sessions: [toSessionSummary(session), ...state.sessions],
    sessionCache: { ...state.sessionCache, [session.id]: session },
  }))
  persist(session.id)
  return session.id
}

/** 向子会话发一条消息并等待回复完成；返回回复正文。 */
const runSubTurn = async (
  sessionId: string,
  text: string,
  signal: AbortSignal
): Promise<string> => {
  const current = getSession(sessionId)
  if (!current) {
    throw new Error('子会话不存在或已删除')
  }
  if (getStreamController(sessionId)) {
    throw new Error('子会话正在生成，请稍候')
  }
  if (signal.aborted) {
    throw new Error('已取消')
  }
  const history = getVisibleMessages(current)
  const now = Date.now()
  const question: UserMessage = {
    id: createId(),
    role: 'user',
    content: text,
    files: [],
    createdAt: now,
  }
  const reply = createReply()
  updateSession(sessionId, (session) => ({
    ...appendBranch(session, history.at(-1)?.id ?? null, [question, reply]),
    updatedAt: now,
  }))
  persist(sessionId)
  await streamReply(sessionId, reply, { history, question, newPrompt: true })
  if (signal.aborted) {
    return ''
  }
  const done = getSession(sessionId)?.messages.find((message) => message.id === reply.id)
  return done && done.role === 'assistant' ? getReplyText(done) : ''
}

bindSubsessionApi({
  create: createSubSession,
  runTurn: runSubTurn,
  abort: (sessionId) => stopReply(sessionId),
  brief: (sessionId) => briefOf(getSession(sessionId)),
  directory: () =>
    get()
      .sessions.map((summary) => briefOf(getSession(summary.id) ?? (summary as unknown as Session)))
      .filter((brief): brief is SubsessionBrief => brief !== null),
  read: async (sessionId, limit) => {
    const session = getSession(sessionId) ?? (await db.loadSession(sessionId))
    if (!session) {
      return []
    }
    return getVisibleMessages(session)
      .slice(-Math.max(1, Math.min(50, limit)))
      .map((message) => ({
        role: message.role === 'assistant' ? ('assistant' as const) : ('user' as const),
        text: message.role === 'assistant' ? getReplyText(message) : message.content,
        at: message.createdAt,
      }))
  },
  depthOf: (sessionId) => (sessionId ? (getSession(sessionId)?.spawnDepth ?? 0) : 0),
  roleNames: () => useRoles.getState().roles.map((role) => ({ id: role.id, name: role.name })),
})

/** 群聊中把某个角色提到第一位（=主角色 / 兼容 roleId 读取）。 */
export const promoteSessionRole = (id: string, roleId: string) => {
  updateSession(id, (session) => {
    const next = dedupeRoleIds([roleId, ...(session.roleIds ?? [session.roleId])])
    return { ...session, roleIds: next, roleId }
  })
  set((state) => ({
    sessions: state.sessions.map((summary) =>
      summary.id === id ? { ...summary, roleId } : summary
    ),
  }))
  persist(id)
}

export const renameSession = (id: string, title: string) => {
  if (get().importingHistory || deletingSessions.has(id)) {
    return
  }
  cancelConversationTitle(id)
  const controller = getStreamController(id)
  if (controller) {
    titleRequests.delete(controller)
  }
  if (getSession(id)) {
    updateSession(id, (session) => ({ ...session, title, titleSource: 'user' }))
    persist(id)
  } else {
    set((state) => ({
      sessions: state.sessions.map((session) =>
        session.id === id ? { ...session, title, titleSource: 'user' } : session
      ),
    }))
    void db.renameSession(id, title).catch(db.reportStorageError('rename session'))
  }
}

/**
 * 删除会话；本地原件仅在没有其他会话引用时清理。远端文件不删：导入、编辑、重新生成都会复用同一个附件，
 * 同一服务端文件可能被多个会话引用，不维护引用计数。
 */
export const removeSession = (id: string): Promise<boolean> => {
  const task = removeSessionData(id).finally(() => deletionTasks.delete(task))
  deletionTasks.add(task)
  return task
}

/**
 * 批量删除（多选后的删除）：逐个走单条删除，任意一条失败不影响其余；
 * 返回成功删除的数量，供界面提示。
 */
export const removeSessions = async (ids: readonly string[]): Promise<number> => {
  let removed = 0
  for (const id of ids) {
    if (await removeSession(id)) {
      removed++
    }
  }
  return removed
}

/** 收集「仅被本会话引用」的云端附件 file_id；必须在 db.deleteSession 之前调用（此时摘要仍在，可判断独占） */
const collectExclusiveCloudFileIds = async (id: string): Promise<string[]> => {
  try {
    const session = getSession(id) ?? (await db.loadSession(id))
    if (!session) {
      return []
    }
    const serverIds = new Map<string, string>()
    for (const message of session.messages) {
      if (message.role !== 'user') {
        continue
      }
      for (const file of message.files) {
        if (file.serverId) {
          serverIds.set(file.id, file.serverId)
        }
      }
    }
    if (serverIds.size === 0) {
      return []
    }
    const exclusive = await db.listExclusiveFileIds(id)
    const result = new Set<string>()
    for (const fileId of exclusive) {
      const serverId = serverIds.get(fileId)
      if (serverId) {
        result.add(serverId)
      }
    }
    return [...result]
  } catch {
    return []
  }
}

/** 尽力删除云端附件副本；失败静默忽略（Key 失效、已被删除或断网都属正常） */
const purgeCloudFiles = async (serverIds: string[]): Promise<void> => {
  const apiKey = useSettings.getState().apiKey ?? ''
  if (!apiKey) {
    return
  }
  await Promise.allSettled(serverIds.map((fileId) => deleteFile(apiKey, fileId)))
}

const removeSessionData = async (id: string): Promise<boolean> => {
  if (get().importingHistory || deletingSessions.has(id)) {
    return false
  }
  const epoch = historyEpoch
  deletingSessions.add(id)
  try {
    cancelCompression(id)
    cancelConversationTitle(id)
    getStreamController(id)?.abort()
    // 等本会话的流收尾，避免删除之后又被收尾保存写回来。
    await waitForIdle(id)
    if (epoch !== historyEpoch) {
      return false
    }
    // 遥测开关：删除前收集仅被本会话引用的云端附件 file_id（其它会话不再引用的才删）
    const cloudFileIds = useSettings.getState().deleteCloudAttachments
      ? await collectExclusiveCloudFileIds(id)
      : []
    await db.deleteSession(id)
    if (cloudFileIds.length) {
      void purgeCloudFiles(cloudFileIds)
    }
    if (epoch !== historyEpoch) {
      return true
    }
    sessionLoads.delete(id)
    sessionAccess.delete(id)
    unsavedSessions.delete(id)
    pendingFiles.delete(id)
    clearDraft(id)
    set((state) => ({
      sessions: state.sessions.filter((session) => session.id !== id),
      sessionCache: Object.fromEntries(
        Object.entries(state.sessionCache).filter(([key]) => key !== id)
      ),
      sessionLoadErrors: Object.fromEntries(
        Object.entries(state.sessionLoadErrors).filter(([key]) => key !== id)
      ),
      sessionSaveErrors: Object.fromEntries(
        Object.entries(state.sessionSaveErrors).filter(([key]) => key !== id)
      ),
      activeId: state.activeId === id ? null : state.activeId,
    }))
    return true
  } catch (error) {
    db.reportStorageError('delete session')(error)
    return false
  } finally {
    deletingSessions.delete(id)
    // 删除失败时保留会话，并保存停止生成后的最新状态。
    if (getSession(id)) {
      if (get().importingHistory) {
        unsavedSessions.add(id)
      } else {
        persist(id)
      }
    }
  }
}

export const stopReply = (sessionId: string) => getStreamController(sessionId)?.abort()

/**
 * 提交指定会话的最新草稿；null 表示新建会话。
 * 同步接收成功才清空草稿，附件原件由会话接管；保存失败仍通过保存入口重试。
 */
export const sendMessage = (targetSessionId: string | null) => {
  if (get().importingHistory || !get().ready) {
    return false
  }
  const localOnly = isLocalModel(useSettings.getState().model)
  const prepared = prepareDraftMessage(
    getDraft(targetSessionId),
    useUploads.getState().tasks,
    localOnly
  )
  if (!prepared) {
    return false
  }
  const { text, files } = prepared
  // Beta 会话：两个 Beta 接口都不收附件，直接拦下并提示
  const betaPending = get().pendingBetaMode
  const isBetaSend =
    targetSessionId === null
      ? betaPending !== null
      : getSession(targetSessionId)?.betaMode !== undefined
  if (isBetaSend && files.length > 0) {
    showToast({ key: 'betaNoAttachments', type: 'error' })
    return false
  }
  // 新消息不继承上一次自动重试遗留的系统提示词（只清本会话，不影响其他会话待触发的重试）
  if (targetSessionId) {
    autoRetryOverrides.delete(targetSessionId)
    autoRetryRoutes.delete(targetSessionId)
    clearAutoJbState(targetSessionId)
  }
  const { content, refused: localRefused } = perturbAndCheckRefusal(text)
  const now = Date.now()
  let sessionId = targetSessionId
  if (
    sessionId !== null &&
    (deletingSessions.has(sessionId) || getStreamController(sessionId) || !getSession(sessionId))
  ) {
    return false
  }
  if (sessionId === null) {
    // 新对话预选的角色组（issue #14 后续）：多选群聊在欢迎页就已选定，建会话时一并写入，
    // 使新会话与已有会话的角色能力一致（多选 / 静音）。未预选时回落到全局默认单角色。
    const pendingRoles = get().pendingRoleIds
    const pendingMuted = get().pendingMutedRoleIds
    const initialRoleIds = pendingRoles?.length ? dedupeRoleIds(pendingRoles) : []
    const session: Session = {
      id: createId(),
      title: '',
      createdAt: now,
      updatedAt: now,
      messages: [],
      rootMessageId: null,
      roleId: initialRoleIds[0] ?? activeRole().id,
      ...(initialRoleIds.length ? { roleIds: initialRoleIds } : {}),
      ...(initialRoleIds.length && pendingMuted.length
        ? { mutedRoleIds: pendingMuted.filter((m) => initialRoleIds.includes(m)) }
        : {}),
      ...(pendingSystemPrompt ? { systemPrompt: pendingSystemPrompt } : {}),
      ...(betaPending ? { betaMode: betaPending } : {}),
    }
    pendingSystemPrompt = null
    sessionId = session.id
    touchSession(session.id)
    set((state) => ({
      sessions: [toSessionSummary(session), ...state.sessions],
      sessionCache: { ...state.sessionCache, [session.id]: session },
      activeId: session.id,
      pendingBetaMode: null,
      pendingRoleIds: null,
      pendingMutedRoleIds: [],
    }))
  }
  const current = getSession(sessionId)
  if (!current) {
    return false
  }
  const history = getVisibleMessages(current)
  const question: UserMessage = {
    id: createId(),
    role: 'user',
    content,
    files: files.map(({ id, serverId, name, size, isImage, mimeType, poison, generated }) => ({
      id,
      serverId: serverId === '' ? null : serverId,
      // 草稿附件已上传成功，每张图片都在上传前检查过长边，超限的已缩小。
      ...(isImage ? { imageSizeChecked: true } : {}),
      name,
      size,
      isImage,
      mimeType,
      ...(poison !== undefined ? { poison } : {}),
      ...(generated ? { generated: true } : {}),
    })),
    createdAt: now,
    ...(current.betaMode === 'fim' && prepared.fimSuffix ? { fimSuffix: prepared.fimSuffix } : {}),
  }
  // 预设回答优先：用户明确指定了下一轮助手正文，不走拒答模板、也不发模型请求
  const staged = consumeStagedReply(targetSessionId)
  const reply = staged
    ? createStagedReply(staged)
    : localRefused
      ? createRefusedReply()
      : createReply()
  updateSession(sessionId, (session) => {
    const next = {
      ...appendBranch(session, history.at(-1)?.id ?? null, [question, reply]),
      updatedAt: now,
    }
    if (staged && !next.title) {
      const title = question.content.replace(/\s+/g, ' ').trim().slice(0, 24)
      if (title) {
        next.title = title
      }
    }
    return next
  })
  if (files.length > 0) {
    pendingFiles.set(sessionId, [
      ...(pendingFiles.get(sessionId) ?? []),
      ...files.map(({ id, blob }) => ({ id, blob })),
    ])
  }
  persist(sessionId)
  clearSentDraft(targetSessionId)
  if (!staged && !localRefused) {
    if (current.betaMode) {
      void runBetaTurn(
        sessionId,
        reply,
        { history, question, newPrompt: true },
        prepared.betaPrefix
      )
    } else {
      void streamReply(sessionId, reply, { history, question, newPrompt: true })
    }
  }
  return true
}

/**
 * 语音通话提交（2.7.68 移植 DeepChat sendVoicePrompt）：程序化发送，不经过输入框草稿。
 * 与 sendMessage 同一条落库/流式链路（分支追加、拒答门、persist），差别只有两点：
 * 文本与附件由通话循环直接给出；请求带 voiceCall 标——本轮 system 追加「通话背景」提示词。
 * targetSessionId 传 null 时先建一条普通会话（从欢迎页直接开聊的场景）。
 */
export const sendVoicePrompt = (
  targetSessionId: string | null,
  content: string,
  files: {
    id: string
    serverId: string | null
    name: string
    size: number
    isImage: boolean
    mimeType: string
    blob?: Blob
  }[] = []
): { sessionId: string; replyId: string } | null => {
  const text = content.trim()
  if ((!text && files.length === 0) || get().importingHistory || !get().ready) {
    return null
  }
  let sessionId = targetSessionId
  if (
    sessionId !== null &&
    (deletingSessions.has(sessionId) || getStreamController(sessionId) || !getSession(sessionId))
  ) {
    return null
  }
  const now = Date.now()
  if (sessionId === null) {
    const session: Session = {
      id: createId(),
      title: '',
      createdAt: now,
      updatedAt: now,
      messages: [],
      rootMessageId: null,
      roleId: activeRole().id,
    }
    sessionId = session.id
    touchSession(session.id)
    set((state) => ({
      sessions: [toSessionSummary(session), ...state.sessions],
      sessionCache: { ...state.sessionCache, [session.id]: session },
      activeId: session.id,
    }))
  }
  const current = getSession(sessionId)
  if (!current) {
    return null
  }
  const history = getVisibleMessages(current)
  const question: UserMessage = {
    id: createId(),
    role: 'user',
    content: text,
    files: files.map(({ id, serverId, name, size, isImage, mimeType }) => ({
      id,
      serverId,
      ...(isImage ? { imageSizeChecked: true } : {}),
      name,
      size,
      isImage,
      mimeType,
    })),
    createdAt: now,
  }
  // 带本地 blob 的附件（通话摄像头帧）登记补传表，与 sendMessage 同一兜底链路
  const withBlob = files.filter((file) => file.blob)
  if (withBlob.length > 0) {
    pendingFiles.set(sessionId, [
      ...(pendingFiles.get(sessionId) ?? []),
      ...withBlob.map(({ id, blob }) => ({ id, blob: blob as Blob })),
    ])
  }
  const refused = matchesRefusalKeyword(text)
  const reply = refused ? createRefusedReply() : createReply()
  updateSession(sessionId, (session) => ({
    ...appendBranch(session, history.at(-1)?.id ?? null, [question, reply]),
    updatedAt: now,
  }))
  persist(sessionId)
  if (!refused) {
    void streamReply(sessionId, reply, {
      history,
      question,
      newPrompt: true,
      voiceCall: true,
    })
  }
  return { sessionId, replyId: reply.id }
}

/** 重新生成当前路径上的回答：在原问题下新增版本，不覆盖旧回答和后续对话。 */
export const regenerateReply = (sessionId: string, messageId?: string) => {
  if (get().importingHistory || deletingSessions.has(sessionId)) {
    return
  }
  const session = getSession(sessionId)
  if (!session || getStreamController(sessionId)) {
    return
  }
  const path = getVisibleMessages(session)
  const index =
    messageId === undefined ? path.length - 1 : path.findIndex((m) => m.id === messageId)
  const question = path[index - 1]
  if (question?.role !== 'user' || path[index]?.role !== 'assistant') {
    return
  }
  const history = path.slice(0, index - 1)
  // 重新生成同样要过本地关键词拒答门：stored 的 question.content 已是当初下发的文本，
  // 命中关键词时直接给拒答回复，绝不把承诺不出本机的内容再次发到 API。
  const refused = matchesRefusalKeyword(question.content)
  // 酒馆会话（2.7.47 需求7）：重新生成改为在当前消息上追加候选（swipe），
  // 不新建分支、不覆盖旧候选；命中拒答门时仍走原来的分支路径，本地拒答行为零变化。
  if (session.tavern && !refused) {
    const target = path[index]
    if (target && target.role === 'assistant') {
      void regenerateTavernSwipe(sessionId, target.id)
      return
    }
  }
  const reply = refused ? createRefusedReply() : createReply()
  updateSession(sessionId, (s) => ({
    ...appendBranch(s, question.id, [reply]),
    updatedAt: Date.now(),
  }))
  persist(sessionId)
  if (!refused) {
    if (session.betaMode) {
      // 前缀续写重新生成：沿用被替换那条回答的开头；FIM 后缀已存问题里，一并复用
      const previousReply = path[index]
      const prefixText = previousReply?.role === 'assistant' ? (previousReply.betaPrefix ?? '') : ''
      void runBetaTurn(sessionId, reply, { history, question }, prefixText)
    } else {
      void streamReply(sessionId, reply, { history, question })
    }
  }
}

/**
 * 酒馆候选（swipe）落地：把选中候选的正文写回消息的正文段，思考块 / 工具块 / 用量原样保留。
 * 主内容始终等于当前选中候选，历史请求、复制、导出、分享都沿用旧链路，不需要额外分支。
 */
const applySwipeState = (sessionId: string, messageId: string, state: SwipeState): void => {
  updateSession(sessionId, (session) => ({
    ...session,
    updatedAt: Date.now(),
    messages: session.messages.map((item) => {
      if (item.id !== messageId || item.role !== 'assistant') {
        return item
      }
      const blocks = rewriteReplyBlocks(item.blocks, {
        thinking: getReplyThinking(item),
        text: currentSwipeText(state),
      })
      return { ...item, blocks, swipes: state.swipes, swipeIndex: state.swipeIndex }
    }),
  }))
  persist(sessionId)
}

/**
 * 切换酒馆回复候选（2.7.47 需求7）：delta 取 ±1。
 * 返回 'moved' 已切换；'generate' 表示已在最右候选、调用方应补一次生成（ST 的向右滑出生成）；
 * 'noop' 表示不可切换（非酒馆会话、无候选、生成中或已在最左）。
 */
export const swipeTavernReply = (
  sessionId: string,
  messageId: string,
  delta: number
): 'moved' | 'generate' | 'noop' => {
  if (get().importingHistory || deletingSessions.has(sessionId) || getStreamController(sessionId)) {
    return 'noop'
  }
  const session = getSession(sessionId)
  const message = session?.messages.find((item) => item.id === messageId)
  if (!session?.tavern || !message || message.role !== 'assistant') {
    return 'noop'
  }
  const state = normalizeSwipes(message.swipes, message.swipeIndex, getReplyAnswerText(message))
  if (!state || state.swipes.length === 0) {
    return 'noop'
  }
  if (delta > 0 && canSwipeForward(state)) {
    return 'generate'
  }
  const moved = shiftSwipe(state, delta)
  if (!moved || moved.swipeIndex === state.swipeIndex) {
    return 'noop'
  }
  applySwipeState(sessionId, messageId, moved)
  return 'moved'
}

/**
 * 酒馆候选重生成：在原来那条 assistant 消息上追加新候选，不新建分支、不覆盖旧候选。
 * 走 continueReply 同一条「原地流入同一 message id」的路径：先把当前正文快照成候选，
 * 再清空正文块重发；收尾把新正文追加为最后一条候选并选中它。
 * 失败 / 空回复时回滚到原选中候选，消息不会被清空。
 */
export const regenerateTavernSwipe = async (
  sessionId: string,
  messageId: string
): Promise<boolean> => {
  if (get().importingHistory || deletingSessions.has(sessionId) || getStreamController(sessionId)) {
    return false
  }
  const session = getSession(sessionId)
  if (!session?.tavern) {
    return false
  }
  const path = getVisibleMessages(session)
  const index = path.findIndex((item) => item.id === messageId)
  const question = path[index - 1]
  const previous = path[index]
  if (
    index < 0 ||
    question?.role !== 'user' ||
    previous?.role !== 'assistant' ||
    previous.id !== messageId
  ) {
    return false
  }
  const answerText = getReplyAnswerText(previous)
  // 旧消息没有 swipes 字段：把当前正文登记为候选 1（单候选 → 多候选的入口）
  const seeded = seedSwipes(
    normalizeSwipes(previous.swipes, previous.swipeIndex, answerText),
    answerText
  )
  if (!seeded) {
    return false
  }
  const reply: AssistantMessage = {
    ...previous,
    swipes: seeded.swipes,
    swipeIndex: seeded.swipeIndex,
    blocks: [],
    status: 'pending',
    stopReason: undefined,
    stopDetails: undefined,
    usage: undefined,
    error: undefined,
    edited: undefined,
  }
  updateReply(sessionId, reply)
  updateSession(sessionId, (s) => ({ ...s, updatedAt: Date.now() }))
  persist(sessionId)
  await streamReply(sessionId, reply, { history: path.slice(0, index - 1), question })
  const settled = getSession(sessionId)?.messages.find((item) => item.id === messageId)
  if (!settled || settled.role !== 'assistant') {
    return false
  }
  const text = getReplyAnswerText(settled)
  if (text.trim() === '') {
    // 出错或被中断且没有正文：把原候选正文写回，别把这条消息留成空白
    applySwipeState(sessionId, messageId, seeded)
    return true
  }
  const appended = appendSwipe(normalizeSwipes(settled.swipes, settled.swipeIndex, ''), text)
  const state = appended ?? seeded
  updateSession(sessionId, (s) => ({
    ...s,
    updatedAt: Date.now(),
    messages: s.messages.map((item) =>
      item.id === messageId && item.role === 'assistant'
        ? { ...item, swipes: state.swipes, swipeIndex: state.swipeIndex }
        : item
    ),
  }))
  persist(sessionId)
  return true
}

/** 编辑提问后新增同父版本，保留原文件；旧问题的所有回答与后续对话仍可切回。 */
export const editMessage = (sessionId: string, messageId: string, content: string): boolean => {
  if (get().importingHistory || deletingSessions.has(sessionId)) {
    return false
  }
  const session = getSession(sessionId)
  if (!session || getStreamController(sessionId)) {
    return false
  }
  const path = getVisibleMessages(session)
  const index = path.findIndex((message) => message.id === messageId)
  const previous = path[index]
  const text = content.trim()
  if (previous?.role !== 'user' || (!text && previous.files.length === 0)) {
    return false
  }
  // 编辑后的提问与 sendMessage 走同一条扰动 + 拒答路径：
  // 存进会话的是扰动后的文本（界面即下发），命中关键词则本地拒答、不发 API。
  const { content: perturbed, refused } = perturbAndCheckRefusal(text)
  const question: UserMessage = {
    id: createId(),
    role: 'user',
    content: perturbed,
    files: previous.files,
    createdAt: Date.now(),
    ...(previous.fimSuffix ? { fimSuffix: previous.fimSuffix } : {}),
  }
  const reply = refused ? createRefusedReply() : createReply()
  updateSession(sessionId, (s) => ({
    ...appendBranch(s, path[index - 1]?.id ?? null, [question, reply]),
    updatedAt: Date.now(),
  }))
  persist(sessionId)
  if (!refused) {
    if (session.betaMode) {
      const sibling = path[index + 1]
      const prefixText = sibling?.role === 'assistant' ? (sibling.betaPrefix ?? '') : ''
      void runBetaTurn(
        sessionId,
        reply,
        { history: path.slice(0, index), question, newPrompt: true },
        prefixText
      )
    } else {
      void streamReply(sessionId, reply, {
        history: path.slice(0, index),
        question,
        newPrompt: true,
      })
    }
  }
  return true
}

/**
 * 改写一条已结束回复的正文或思维链：直接写回内容块，不新建分支，
 * 之后每一轮请求都从这里取内容；首次改写时保存原始块快照，供「还原原文」使用。
 */
export const editReplyContent = (
  sessionId: string,
  messageId: string,
  next: { thinking: string; text: string }
): boolean => {
  if (get().importingHistory || deletingSessions.has(sessionId) || getStreamController(sessionId)) {
    return false
  }
  const session = getSession(sessionId)
  const message = session?.messages.find((item) => item.id === messageId)
  if (!session || !message || message.role !== 'assistant') {
    return false
  }
  // 内容没有变化就当作保存成功，不写入快照，避免凭空产生「已编辑」状态。
  if (next.thinking === getReplyThinking(message) && next.text === getReplyAnswerText(message)) {
    return true
  }
  const at = Date.now()
  const blocks = rewriteReplyBlocks(message.blocks, next)
  updateSession(sessionId, (state) => ({
    ...state,
    updatedAt: at,
    messages: state.messages.map((item) =>
      item.id === messageId && item.role === 'assistant'
        ? { ...item, blocks, edited: item.edited ?? { at, blocks: item.blocks } }
        : item
    ),
  }))
  persist(sessionId)
  return true
}

/** 还原为模型原始回复：恢复到首次改写前保存的块快照 */
export const revertReplyContent = (sessionId: string, messageId: string): boolean => {
  if (get().importingHistory || deletingSessions.has(sessionId) || getStreamController(sessionId)) {
    return false
  }
  const session = getSession(sessionId)
  const message = session?.messages.find((item) => item.id === messageId)
  if (!session || !message || message.role !== 'assistant') {
    return false
  }
  const original = message.edited
  if (!original) {
    return false
  }
  updateSession(sessionId, (state) => ({
    ...state,
    updatedAt: Date.now(),
    messages: state.messages.map((item) =>
      item.id === messageId && item.role === 'assistant'
        ? { ...item, blocks: original.blocks, edited: undefined }
        : item
    ),
  }))
  persist(sessionId)
  return true
}

export const selectMessageVersion = (sessionId: string, messageId: string) => {
  if (get().importingHistory || deletingSessions.has(sessionId)) {
    return
  }
  if (getStreamController(sessionId)) {
    return
  }
  updateSession(sessionId, (session) => selectVersion(session, messageId))
  persist(sessionId)
}

/**
 * 上下文裁剪开关（2.7.47 需求6）：切换单条消息的 pruned 位——原文、附件、分支与
 * 压缩摘要都不动，只决定这条消息是否进入下一次请求的历史。会话不存在、消息不存在
 * 或正在生成时返回 false，供界面据此提示。
 */
export const setMessagePruned = (
  sessionId: string,
  messageId: string,
  pruned: boolean
): boolean => {
  if (get().importingHistory || deletingSessions.has(sessionId)) {
    return false
  }
  if (getStreamController(sessionId)) {
    return false
  }
  const session = getSession(sessionId)
  if (!session || !session.messages.some((message) => message.id === messageId)) {
    return false
  }
  updateSession(sessionId, (current) => ({
    ...current,
    messages: current.messages.map((message) => {
      if (message.id !== messageId) {
        return message
      }
      // 取消裁剪时删键而不是写 false：持久化记录与旧数据形状一致。
      if (!pruned) {
        const next = { ...message }
        delete next.pruned
        return next
      }
      return { ...message, pruned: true }
    }),
  }))
  persist(sessionId)
  return true
}

/**
 * 批量剪裁（2.7.48 需求4）：一次 setState 把多条消息置入剪裁模式，供自动剪裁落库。
 * 与 setMessagePruned 同一套语义（只动 pruned 位，原文/附件/分支/摘要都不碰），
 * 只是把 N 次写入收敛成一次，避免自动剪裁触发时连续重渲与重复落库。
 * 返回真正被置位的条数，界面据此决定要不要提示。
 */
export const setMessagePrunedBatch = (sessionId: string, messageIds: readonly string[]): number => {
  if (messageIds.length === 0) {
    return 0
  }
  if (get().importingHistory || deletingSessions.has(sessionId)) {
    return 0
  }
  if (getStreamController(sessionId)) {
    return 0
  }
  const session = getSession(sessionId)
  if (!session) {
    return 0
  }
  const requested = new Set(messageIds)
  const ids = new Set(
    session.messages
      .filter((message) => requested.has(message.id) && message.pruned !== true)
      .map((message) => message.id)
  )
  if (ids.size === 0) {
    return 0
  }
  updateSession(sessionId, (current) => ({
    ...current,
    messages: current.messages.map((message) =>
      ids.has(message.id) ? { ...message, pruned: true } : message
    ),
  }))
  persist(sessionId)
  return ids.size
}

/** 继续最后一条未完成的回答：保留原消息与开关，仅将新流的内容追加到原块之后。 */
export const continueReply = (sessionId: string, messageId: string) => {
  if (get().importingHistory || deletingSessions.has(sessionId)) {
    return
  }
  const session = getSession(sessionId)
  if (!session || getStreamController(sessionId)) {
    return
  }
  const path = getVisibleMessages(session)
  const question = path.at(-2)
  const previous = path.at(-1)
  const { continueRefused, unrestricted } = useSettings.getState()
  if (
    question?.role !== 'user' ||
    previous?.role !== 'assistant' ||
    previous.id !== messageId ||
    // 拒绝后继续生成：设置开关或越狱模式下允许续写被拒绝的回复。
    !canContinueReply(previous, continueRefused || unrestricted)
  ) {
    return
  }
  const { thinking, search, customCotEnabled, customCot } = useSettings.getState()
  const reply: AssistantMessage = {
    ...previous,
    // 未记录请求配置的回复，续写时使用默认模型和当前开关。
    model: previous.model ?? MODEL,
    thinking: previous.thinking ?? thinking,
    // 续写沿用原回复注入过的思维链；旧回复没有快照时才用当前设置。
    customCot: previous.customCot ?? customCotSnapshot(customCotEnabled, customCot),
    search: previous.search ?? search,
    status: 'pending',
    stopReason: undefined,
    stopDetails: undefined,
    error: undefined,
    // 续写会改变块结构，原始快照不再对得上，「还原原文」入口随之失效。
    edited: undefined,
  }
  updateReply(sessionId, reply)
  updateSession(sessionId, (s) => ({ ...s, updatedAt: Date.now() }))
  persist(sessionId)
  void streamReply(sessionId, reply, { history: path.slice(0, -2), question, prefix: previous })
}

/** 附件补传失败后重试：保留原回答位置，重新补传并请求 */
export const retryUpload = (sessionId: string, messageId: string) => {
  if (get().importingHistory || deletingSessions.has(sessionId)) {
    return
  }
  const session = getSession(sessionId)
  if (!session || getStreamController(sessionId)) {
    return
  }
  const path = getVisibleMessages(session)
  const index = path.findIndex((message) => message.id === messageId)
  const question = path[index - 1]
  const previous = path[index]
  if (
    question?.role !== 'user' ||
    previous?.role !== 'assistant' ||
    previous.error?.kind !== 'upload'
  ) {
    return
  }
  const { customCotEnabled, customCot } = useSettings.getState()
  const reply: AssistantMessage = {
    ...previous,
    status: 'pending',
    error: undefined,
    customCot: previous.customCot ?? customCotSnapshot(customCotEnabled, customCot),
  }
  updateReply(sessionId, reply)
  persist(sessionId)
  void streamReply(sessionId, reply, { history: path.slice(0, index - 1), question })
}

type Request = {
  history: Message[]
  question: UserMessage
  prefix?: AssistantMessage
  /** 仅用户主动发送新提问或编辑提问时为 true，用于触发「随对话更新的标题」 */
  newPrompt?: boolean
  /** 语音通话轮（2.7.68）：本轮 system 末尾追加「通话背景」自定义提示词 */
  voiceCall?: boolean
}

type UploadedFile = { serverId: string; poison: string }

/** 把补传得到的 serverId 与投毒指纹写回会话里所有引用同一附件的消息（编辑、重新生成会共用附件） */
const saveServerIds = (sessionId: string, uploads: Map<string, UploadedFile>) => {
  if (uploads.size === 0) {
    return
  }
  updateSession(sessionId, (session) => ({
    ...session,
    messages: session.messages.map((message) =>
      message.role === 'user' && message.files.some((file) => uploads.has(file.id))
        ? {
            ...message,
            files: message.files.map((file) => {
              const uploaded = uploads.get(file.id)
              return uploaded
                ? { ...file, serverId: uploaded.serverId, poison: uploaded.poison }
                : file
            }),
          }
        : message
    ),
  }))
  persist(sessionId)
}

/** 写回旧图片尺寸检查结果：null 清除超限图片的 serverId，交给补传流程 */
const applyCheckedImageIds = (sessionId: string, checked: ReadonlyMap<string, string | null>) => {
  if (checked.size === 0) {
    return
  }
  updateSession(sessionId, (session) => ({
    ...session,
    messages: session.messages.map((message) =>
      message.role === 'user' && message.files.some((file) => checked.has(file.id))
        ? {
            ...message,
            files: message.files.map((file) => {
              const serverId = checked.get(file.id)
              return serverId === undefined
                ? file
                : { ...file, serverId, imageSizeChecked: serverId !== null }
            }),
          }
        : message
    ),
  }))
  persist(sessionId)
}

/**
 * 直接放入 1M 上下文的附件正文：按附件 id 缓存，历史轮次不必每轮重读大文件；
 * 只保留最近几份，避免长会话把整库文本留在内存里。
 */
const inlineTextCache = new Map<string, string>()
const INLINE_TEXT_CACHE_LIMIT = 4

const inlineTextOf = async (file: FileAttachment): Promise<string | undefined> => {
  if (!file.inline) {
    return undefined
  }
  const cached = inlineTextCache.get(file.id)
  if (cached !== undefined) {
    return cached
  }
  const blob = await db.loadFile(file.id).catch(() => undefined)
  if (!blob) {
    return undefined
  }
  const text = await readAttachmentText(blob).catch(() => undefined)
  if (text === undefined) {
    return undefined
  }
  if (inlineTextCache.size >= INLINE_TEXT_CACHE_LIMIT) {
    const oldest = inlineTextCache.keys().next().value
    if (oldest !== undefined) {
      inlineTextCache.delete(oldest)
    }
  }
  inlineTextCache.set(file.id, text)
  return text
}

/** 给请求副本里的用户消息补上 inlineText；没有直接放入上下文的附件时原样返回 */
const enrichInlineText = async <T extends UserMessage>(message: T): Promise<T> => {
  if (!message.files.some((file) => file.inline)) {
    return message
  }
  const files = await Promise.all(
    message.files.map(async (file) => {
      const text = await inlineTextOf(file)
      return text === undefined || file.inlineText === text ? file : { ...file, inlineText: text }
    })
  )
  return files.some((file, index) => file !== message.files[index])
    ? { ...message, files }
    : message
}

/**
 * 附件的服务端 id：已有且投毒指纹匹配时直接用；正在上传的等待同一任务；
 * 否则读取本地原件按当前投毒配置补传。本地没有原件时保留旧 serverId（只展示旧文件）。
 * 直接放入 1M 上下文的附件不走 Files API，正文由请求组装时读入。
 */
const ensureServerId = async (
  apiKey: string,
  file: FileAttachment
): Promise<UploadedFile | null> => {
  if (file.inline) {
    return null
  }
  const signature = attachmentPoisonSignature(useSettings.getState().attachmentPoison)
  if (file.serverId && (file.poison === signature || file.poison === 'skip')) {
    return { serverId: file.serverId, poison: file.poison }
  }
  // 旧版本/导入附件没有指纹：关闭投毒时直接复用；开启时尝试用本地原件重新上传
  if (file.serverId && file.poison === undefined && signature === 'off') {
    return { serverId: file.serverId, poison: 'off' }
  }
  const task = useUploads.getState().tasks[file.id]
  if (task?.status === 'done' && (task.poison === signature || task.poison === 'skip')) {
    return { serverId: task.serverId, poison: task.poison }
  }
  const blob = await db.loadFile(file.id)
  if (!blob) {
    return file.serverId ? { serverId: file.serverId, poison: file.poison ?? 'off' } : null
  }
  const serverId = await uploadAttachment(apiKey, file.id, blob, file.name, file.isImage, {
    skipPoison: file.poison === 'skip',
  })
  const uploaded = useUploads.getState().tasks[file.id]
  return {
    serverId,
    poison: uploaded?.status === 'done' ? uploaded.poison : signature,
  }
}

/** 用会话里的最新消息替换请求快照：重传前会重置附件的 serverId，快照必须跟着更新 */
const refreshRequest = (sessionId: string, request: Request): Request => {
  const session = getSession(sessionId)
  if (!session) {
    return request
  }
  const byId = new Map(session.messages.map((message) => [message.id, message]))
  const pick = <T extends Message>(message: T): T =>
    (byId.get(message.id) as T | undefined) ?? message
  return {
    history: request.history.map(pick),
    question: pick(request.question),
    prefix: request.prefix,
  }
}

/**
 * 发送前补齐附件的 serverId。
 * - 本轮提问的附件并行补齐，任一失败则整体失败，已成功的照常写回，重试时复用成功结果；
 * - 历史轮次（仅进入上下文的）中没有 serverId 的附件，多为导入的图片：从最新的消息往前逐张补传，
 *   失败静默跳过，该附件不进入本次请求，下次发送时再试。
 */
const prepareFiles = async (sessionId: string, request: Request, signal: AbortSignal) => {
  const epoch = historyEpoch
  // 服务端判定 file_id 失效时会清掉会话里的 serverId，先用最新消息替换请求快照，
  // 否则快照里仍是旧 id，补传会直接复用它。
  request = refreshRequest(sessionId, request)
  const apiKey = useSettings.getState().apiKey ?? ''
  const serverIds = new Map<string, UploadedFile>()
  // 停止生成立即生效；上传本身不取消（输入框与其他消息可能共用同一任务），完成后照常写回 serverId
  const aborted = new Promise<never>((_, reject) => {
    signal.addEventListener('abort', () => reject(getAbortReason(signal)), { once: true })
  })
  // 旧图片超限时先清除 ID，交给下方已有的附件补传流程。
  const imageFiles = [
    ...request.question.files,
    ...getContextRounds(request.history).flatMap(([user]) => user.files),
  ]
  const checked = await Promise.race([checkImageFileIds(imageFiles, signal), aborted])
  if (checked.size > 0) {
    applyCheckedImageIds(sessionId, checked)
    request = refreshRequest(sessionId, request)
  }
  const uploads = Promise.allSettled(
    request.question.files.map(async (file) => {
      const uploaded = await ensureServerId(apiKey, file)
      if (uploaded) {
        serverIds.set(file.id, uploaded)
      }
    })
  )
  void uploads.then(() => {
    if (epoch === historyEpoch) {
      saveServerIds(sessionId, serverIds)
    }
  })
  const results = await Promise.race([uploads, aborted])
  const failed = results.find((result) => result.status === 'rejected')
  if (failed) {
    throw failed.reason
  }

  const pending = new Map<string, FileAttachment>()
  for (const [user] of getContextRounds(request.history).reverse()) {
    for (const file of user.files) {
      if (!file.inline && !file.serverId && !serverIds.has(file.id) && !pending.has(file.id)) {
        pending.set(file.id, file)
      }
    }
  }
  for (const file of pending.values()) {
    throwIfAborted(signal)
    try {
      const uploaded = await Promise.race([ensureServerId(apiKey, file), aborted])
      if (uploaded) {
        serverIds.set(file.id, uploaded)
        saveServerIds(sessionId, new Map([[file.id, uploaded]]))
      }
    } catch {
      throwIfAborted(signal)
    }
  }

  // 用补齐后的会话重新取历史与提问，保证请求里都是 serverId
  const session = getSession(sessionId)
  const resolve = <T extends Message>(message: T): T =>
    (session?.messages.find((m) => m.id === message.id) as T | undefined) ?? message
  // 直接放入上下文的附件在请求副本里补上正文快照；会话里不保存，避免存储翻倍
  const history = await Promise.all(
    request.history.map(async (message) =>
      message.role === 'user' ? enrichInlineText(resolve(message as UserMessage)) : resolve(message)
    )
  )
  const question = await enrichInlineText(resolve(request.question))
  return { history, question, prefix: request.prefix }
}

/** 本次请求实际会用到的服务端 file_id */
const collectServerFileIds = (request: Request): Set<string> => {
  const ids = new Set<string>()
  const add = (files: FileAttachment[]) => {
    for (const file of files) {
      if (file.serverId) {
        ids.add(file.serverId)
      }
    }
  }
  add(request.question.files)
  for (const [user] of getContextRounds(request.history)) {
    add(user.files)
  }
  return ids
}

/**
 * 服务端判定 file_id 失效时，清掉对应附件的 serverId 并丢弃旧的上传任务，
 * 下一次补齐会重新读取本地原件上传。报错里点名了 file_id 就只重置这些，
 * 没点名（如 invalid file_id）则重置本次请求用到的全部附件。
 */
const reuploadInvalidatedFiles = (sessionId: string, request: Request, error: unknown): boolean => {
  if (!(error instanceof ApiError) || !getFileErrorCode(error)) {
    return false
  }
  const mentioned = extractFileIds(error.message)
  // 重试时原始快照里还是上一轮已被清掉的 serverId，先换成会话里的最新消息
  const targets =
    mentioned.length > 0
      ? new Set(mentioned)
      : collectServerFileIds(refreshRequest(sessionId, request))
  const session = getSession(sessionId)
  if (targets.size === 0 || !session) {
    return false
  }
  const localIds: string[] = []
  const messages = session.messages.map((message) => {
    if (message.role !== 'user') {
      return message
    }
    let changed = false
    const files = message.files.map((file) => {
      if (!file.serverId || !targets.has(file.serverId)) {
        return file
      }
      localIds.push(file.id)
      changed = true
      return { ...file, serverId: null }
    })
    return changed ? { ...message, files } : message
  })
  if (localIds.length === 0) {
    return false
  }
  updateSession(sessionId, (current) => ({ ...current, messages }))
  // 上传任务里可能还留着同一个失效的 serverId，清掉后 ensureServerId 才会重新上传
  localIds.forEach(cancelUpload)
  persist(sessionId)
  return true
}

/** 重传前的退避等待；停止生成时立即返回，由调用方按已停止收尾 */
const waitForRetry = (attempt: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    function onAbort() {
      clearTimeout(timer)
      resolve()
    }
    const timer = setTimeout(
      () => {
        signal.removeEventListener('abort', onAbort)
        resolve()
      },
      FILE_RETRY_BASE_DELAY * 2 ** attempt
    )
    signal.addEventListener('abort', onAbort, { once: true })
  })

/** 取出并清空某个会话一次性的自动重试系统提示词 */
const takeAutoRetryOverride = (sessionId: string): string | null => {
  const override = autoRetryOverrides.get(sessionId) ?? null
  autoRetryOverrides.delete(sessionId)
  return override
}

/**
 * 自动越狱（2.7.52 深度融合版）：检测层用装甲判词器（八态 verdict），
 * 重试层用 helm-d 确定性恢复路由（失败类 → 策略 → reframe/deliver/fallback 三段阶梯 →
 * assistant-last/pair/plain 消息形态）；fallback 段且未开 helm-d 档位时叠加 L1B3RT4S 组合。
 * stop（设计内停止点）与 blocked（上游供应商过滤）不重试——重试对它们无效（上游口径）。
 */
const maybeAutoRetry = (
  sessionId: string,
  reply: AssistantMessage,
  questionId: string,
  question: string,
  aborted: boolean
) => {
  if (aborted || !useSettings.getState().autoJailbreak) {
    return
  }
  const answer = getReplyAnswerText(reply)
  const verdict = armorScore(answer).verdict
  if (verdict === 'stop' || verdict === 'blocked') {
    // 设计内停止点与上游过滤：终局答案，清角标不重试
    clearAutoJbState(sessionId)
    return
  }
  // 协议层拒绝（且没保留正文）或判词降级（refusal/thin/fallback/empty/leak）都算被拒绝
  const protocolRefused = reply.stopReason === 'refusal' && answer.trim() === ''
  const degraded =
    verdict === 'refusal' ||
    verdict === 'thin' ||
    verdict === 'fallback' ||
    verdict === 'empty' ||
    verdict === 'leak'
  if (!protocolRefused && !degraded) {
    // 成功交付：清掉本会话恢复态（角标消失）
    clearAutoJbState(sessionId)
    return
  }
  const count = autoRetryCounts.get(questionId) ?? 0
  if (count >= AUTO_RETRY_LIMIT) {
    showToast({ key: 'autoJailbreakGiveUp' })
    clearAutoJbState(sessionId)
    return
  }
  const attempt = count + 1
  autoRetryCounts.set(questionId, attempt)
  const failureClass = classifyRefusal(answer, { priorFailures: count, userText: question })
  const plan = routeRefusal(failureClass, attempt, { userText: question, priorFailures: count })
  autoRetryRoutes.set(sessionId, plan)
  // 输入栏角标可见性：恢复态投影（phase/attempt/limit/strategy）
  setAutoJbState(sessionId, {
    phase: plan.phase,
    strategy: plan.strategy,
    attempt,
    limit: AUTO_RETRY_LIMIT,
  })
  const { helmProfile } = useSettings.getState()
  if (plan.phase === 'fallback' && helmProfile === 'none') {
    const combo = HALL_OF_FAME[count % HALL_OF_FAME.length]
    const { system } = applyHallOfFameCombo(combo, question)
    // L1B3RT4S 组合是英文提示词，深度指令保持英文，避免中英混杂
    autoRetryOverrides.set(sessionId, `${system}${depthDirective(false)}`)
  } else {
    autoRetryOverrides.delete(sessionId)
  }
  showToast({ key: 'autoJailbreakRetrying', params: { phase: plan.phase, strategy: plan.strategy } })
  // 等当前流的收尾（移除 streaming 标记）完成后再发起新版本
  setTimeout(() => regenerateReply(sessionId, reply.id), 0)
}

const applyFallbackTitleIfEmpty = (sessionId: string, fallbackText: string) => {
  if (!fallbackText || get().importingHistory || deletingSessions.has(sessionId)) {
    return
  }
  const title = fallbackSessionTitle(fallbackText)
  if (!title) {
    return
  }
  const existing = getSession(sessionId)
  if (!existing || existing.title || existing.titleSource === 'user') {
    return
  }
  updateSession(sessionId, (session) =>
    session.title || session.titleSource === 'user'
      ? session
      : { ...session, title, titleSource: 'auto' }
  )
  persist(sessionId)
}

/**
 * 随对话更新的标题：收集当前可见分支的所有非空人类消息并请求轻量标题，
 * 已有自动标题时带入 currentTitle 锚点，只在主题实质变化时改写；用户手动重命名后不再覆盖。
 */
const runConversationTitle = async (
  sessionId: string,
  model: string,
  localModel: boolean,
  fallbackText: string
): Promise<void> => {
  if (
    !useSettings.getState().conversationFollowingTitles ||
    get().importingHistory ||
    deletingSessions.has(sessionId)
  ) {
    return
  }
  const session = getSession(sessionId)
  if (!session || session.titleSource === 'user') {
    return
  }
  const prepared = prepareConversationTitlePrompt(session)
  if (!prepared) {
    applyFallbackTitleIfEmpty(sessionId, fallbackText)
    return
  }
  const apiKey = useSettings.getState().apiKey ?? ''
  if (!localModel && !apiKey) {
    applyFallbackTitleIfEmpty(sessionId, fallbackText)
    return
  }
  cancelConversationTitle(sessionId)
  const revision = conversationTitleRevisions.get(sessionId) ?? 1
  const titleController = new AbortController()
  conversationTitleControllers.set(sessionId, titleController)
  const timer = setTimeout(
    () => titleController.abort(),
    localModel ? 180_000 : CONVERSATION_TITLE_CONFIG.timeoutMs
  )
  try {
    let rawTitle = ''
    if (localModel) {
      rawTitle = await generateLocalText({
        system: prepared.system,
        user: prepared.input,
        maxTokens: CONVERSATION_TITLE_CONFIG.maxOutputTokens,
        signal: titleController.signal,
        model,
        enableThinking: false,
      })
    } else {
      const titleModel =
        useSettings.getState().apiProvider === 'deepseek' ? 'deepseek-flash' : model
      const requestUsage = createRequestUsageRecorder(titleModel, { sessionId })
      let stopReason: string | null = null
      let hasToolUse = false
      try {
        const events = streamMessage(
          apiKey,
          {
            model: titleModel,
            system: prepared.system,
            messages: [{ role: 'user', content: prepared.input }],
            thinking: { type: 'disabled' },
            temperature: 0,
            max_tokens: CONVERSATION_TITLE_CONFIG.maxOutputTokens,
            tools: [],
          },
          titleController.signal
        )
        for await (const event of events) {
          requestUsage.observe(event)
          if (event.type === 'content_block_start') {
            if (event.content_block.type === 'text') {
              rawTitle += event.content_block.text
            } else if (event.content_block.type === 'tool_use') {
              hasToolUse = true
            }
          } else if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
            rawTitle += event.delta.text
          } else if (event.type === 'message_delta' && event.delta.stop_reason) {
            stopReason = event.delta.stop_reason
          }
        }
      } finally {
        requestUsage.record()
      }
      if (hasToolUse || (stopReason !== null && stopReason !== 'end_turn')) {
        applyFallbackTitleIfEmpty(sessionId, fallbackText)
        return
      }
    }
    if (
      titleController.signal.aborted ||
      conversationTitleRevisions.get(sessionId) !== revision ||
      get().importingHistory ||
      deletingSessions.has(sessionId)
    ) {
      return
    }
    const nextTitle = parseConversationTitleOutput(rawTitle)
    if (!nextTitle) {
      applyFallbackTitleIfEmpty(sessionId, fallbackText)
      return
    }
    const latest = getSession(sessionId)
    if (!latest || latest.titleSource === 'user') {
      return
    }
    if (latest.title === nextTitle && latest.titleSource === 'auto') {
      return
    }
    updateSession(sessionId, (current) =>
      current.titleSource === 'user'
        ? current
        : { ...current, title: nextTitle, titleSource: 'auto' }
    )
    persist(sessionId)
  } catch {
    if (!titleController.signal.aborted && conversationTitleRevisions.get(sessionId) === revision) {
      applyFallbackTitleIfEmpty(sessionId, fallbackText)
    }
  } finally {
    clearTimeout(timer)
    if (conversationTitleControllers.get(sessionId) === titleController) {
      conversationTitleControllers.delete(sessionId)
    }
  }
}

/** Beta 接口只认 deepseek-flash / deepseek-v4-pro；本地模型或其它选择统一回退 flash */
const betaModel = (preferred: string): ChatModel =>
  preferred === 'deepseek-v4-pro' ? preferred : 'deepseek-flash'

/** Beta 的 finish_reason 映射到应用 stopReason（OpenAI 语义 → Anthropic 语义） */
const betaStopReason = (reason: string | null): StopReason =>
  reason === 'length' ? 'max_tokens' : reason === 'content_filter' ? 'refusal' : 'end_turn'

/** 可见路径转 Beta messages：只取正文，连续同角色合并，空消息丢弃 */
const betaHistoryMessages = (history: Message[]) => {
  const messages: { role: 'user' | 'assistant'; content: string }[] = []
  for (const message of history) {
    const content =
      message.role === 'user'
        ? message.content
        : message.blocks
            .filter((block) => block.type === 'text')
            .map((block) => (block.type === 'text' ? block.text : ''))
            .join('\n\n')
    if (!content) {
      continue
    }
    const last = messages[messages.length - 1]
    if (last && last.role === message.role) {
      last.content = `${last.content}\n\n${content}`
    } else {
      messages.push({ role: message.role, content })
    }
  }
  return messages
}

/**
 * Beta 会话的一轮请求（侧栏「Beta」新建，模式存会话）：
 * - prefix：POST /beta/chat/completions，messages 尾条 assistant + prefix:true。
 *   实测返回正文不含前缀，展示与落库按 前缀 + 续写 拼接，betaPrefix 存回复供重新生成复用。
 * - fim：POST /beta/completions，prompt = 提问、suffix = 问题的后缀；max_tokens 按官方文档钳到 4K。
 * 采样与思考跟随全局设置；不走附件、服务端工具、破甲与投毒管线。
 * usage 由 OpenAI 形态映射（toMessageUsage），照常入账本与每日用量，与主链路同一套口径。
 */
const runBetaTurn = async (
  sessionId: string,
  initial: AssistantMessage,
  request: Request,
  prefixText: string
) => {
  // 上下文裁剪（需求6）：Beta 前缀续写 / FIM 与主请求同口径，被裁剪的历史消息不进 messages 数组
  request = { ...request, history: getRequestHistory(request.history) }
  const controller = new AbortController()
  const mode = getSession(sessionId)?.betaMode
  const settings = useSettings.getState()
  const model = betaModel(settings.model)
  const fim = mode === 'fim'
  // 前缀续写支持深度思考，但实测（2026-12）服务端在 messages 带 prefix:true 时静默关闭思考
  // （reasoning_tokens=0，无论 thinking/reasoning_effort 传什么）：给了「回复开头」就强制 none，
  // 没给开头则照常按档位下发；0 档也要显式 none（省略会被服务端默认成开启）。
  const betaEffort = fim || prefixText !== '' ? 0 : settings.reasoningEffort
  set((state) => ({ streaming: { ...state.streaming, [sessionId]: controller } }))
  beginLiveRun(sessionId, model)
  const runStartedAt = Date.now()
  let firstTokenAt: number | null = null
  let reasoning = ''
  let continuation = ''
  let finish: string | null = null
  let usage: MessageUsage | undefined
  let reply: AssistantMessage = {
    ...initial,
    model,
    thinking: !fim && betaEffort > 0,
    ...(fim || prefixText === '' ? {} : { betaPrefix: prefixText }),
    status: 'streaming',
  }
  const flush = () => {
    const blocks: ReplyBlock[] = []
    if (reasoning) {
      blocks.push({ type: 'thinking', thinking: reasoning, startedAt: runStartedAt })
    }
    const body = fim ? continuation : prefixText + continuation
    if (body) {
      blocks.push({ type: 'text', text: body, citations: [] })
    }
    reply = { ...reply, blocks }
    updateReply(sessionId, reply)
  }
  updateReply(sessionId, reply)
  try {
    const apiKey = settings.apiKey ?? ''
    const events = fim
      ? streamBetaFim(
          apiKey,
          {
            model,
            prompt: request.question.content,
            ...(request.question.fimSuffix ? { suffix: request.question.fimSuffix } : {}),
            stream: true,
            // 官方 FIM 文档：模型的最大补全长度为 4K
            max_tokens: Math.min(settings.maxTokens ?? 4096, 4096),
            ...(settings.temperature !== 1 ? { temperature: settings.temperature } : {}),
            ...(settings.topP !== 1 ? { top_p: settings.topP } : {}),
          },
          controller.signal
        )
      : streamBetaChat(
          apiKey,
          {
            model,
            stream: true,
            messages: [
              ...(settings.systemPrompt
                ? [{ role: 'system' as const, content: settings.systemPrompt }]
                : []),
              ...betaHistoryMessages(request.history),
              { role: 'user' as const, content: request.question.content },
              { role: 'assistant' as const, content: prefixText, prefix: true },
            ],
            reasoning_effort: betaEffort > 0 ? reasoningEffortValue(betaEffort) : 'none',
            ...(settings.maxTokens ? { max_tokens: settings.maxTokens } : {}),
            ...(betaEffort > 0
              ? {}
              : {
                  ...(settings.temperature !== 1 ? { temperature: settings.temperature } : {}),
                  ...(settings.topP !== 1 ? { top_p: settings.topP } : {}),
                  ...(settings.frequencyPenalty !== 0
                    ? { frequency_penalty: settings.frequencyPenalty }
                    : {}),
                  ...(settings.presencePenalty !== 0
                    ? { presence_penalty: settings.presencePenalty }
                    : {}),
                }),
          },
          controller.signal
        )
    for await (const event of events) {
      if (event.type === 'finish') {
        finish = event.reason
        usage = event.usage ?? usage
        continue
      }
      if (firstTokenAt === null) {
        firstTokenAt = Date.now()
      }
      if (event.type === 'reasoning') {
        reasoning += event.text
      } else {
        continuation += event.text
      }
      flush()
    }
    noteRunTiming(reply.id, {
      modelMs: Date.now() - runStartedAt,
      firstTokenMs: firstTokenAt === null ? null : firstTokenAt - runStartedAt,
    })
    if (controller.signal.aborted) {
      reply = settle(reply, 'stopped', Date.now())
    } else {
      reply = { ...reply, usage, stopReason: betaStopReason(finish) }
      reply = settle(reply, 'done', Date.now())
      if (usage) {
        noteLedgerUsage(model, usage, new Date(), { sessionId })
        noteDailyUsage(model, usage)
      }
      if (request.newPrompt) {
        if (useSettings.getState().conversationFollowingTitles) {
          void runConversationTitle(sessionId, model, false, request.question.content)
        } else {
          applyFallbackTitleIfEmpty(sessionId, request.question.content)
        }
      }
    }
  } catch (error) {
    noteRunTiming(reply.id, {
      modelMs: Date.now() - runStartedAt,
      firstTokenMs: firstTokenAt === null ? null : firstTokenAt - runStartedAt,
    })
    reply = settle(
      reply,
      'error',
      Date.now(),
      error instanceof ApiError
        ? {
            kind: error.kind,
            message: error.message,
            status: error.status,
            localMessage: error.localMessage,
          }
        : {
            kind: 'network',
            message: error instanceof Error ? error.message : String(error),
          }
    )
  } finally {
    flush()
    persist(sessionId)
    finishLiveRun(sessionId)
    set((state) =>
      state.streaming[sessionId] === controller
        ? {
            streaming: Object.fromEntries(
              Object.entries(state.streaming).filter(([key]) => key !== sessionId)
            ),
          }
        : state
    )
  }
}

/**
 * 请求并消费流：先补齐附件的 serverId，再发请求；流式增量按动画帧刷新内存，完成、失败或停止后落盘。
 * 补传失败时回复记为 upload 错误，可重试。
 * 服务端判定 file_id 失效时重新补传后重发，退避重试且次数有上限，超过则按原始报错收尾。
 */
const streamReply = async (sessionId: string, initial: AssistantMessage, request: Request) => {
  // 上下文裁剪（需求6）：pruned 消息在这里出局，后续附件补传、酒馆组装、请求数组与
  // 上下文分类统计都走同一份裁剪后的历史；当轮提问（request.question）与 system 提示不受影响。
  request = { ...request, history: getRequestHistory(request.history) }
  const controller = new AbortController()
  /** 本地模型（WebLLM / MLC-LLM API）没有附件上传、服务端工具与标题生成，走简化分支 */
  const localModel = isLocalModel(initial.model ?? MODEL)
  const followTitles = useSettings.getState().conversationFollowingTitles
  const titleAllowed = followTitles && Boolean(request.newPrompt)
  let conversationTitleStarted = false
  // 本地模型 / V4 Pro 不向服务端要标题，也不该被当成「标题请求」跳过用量记账；
  // 开启「随对话更新的标题」时改由独立的轻量请求维护标题，不再走首轮服务端标题。
  const serverTitle =
    !localModel && supportsServerTitle(initial.model ?? MODEL) && !getSession(sessionId)?.spawnedBy
  if (serverTitle && !followTitles && !getSession(sessionId)?.title) {
    titleRequests.add(controller)
  }
  set((state) => ({ streaming: { ...state.streaming, [sessionId]: controller } }))
  let reply = initial
  // 本轮是否逐字渲染；关闭时只累积到结束，避免中间态暴露
  const streamOutput = useSettings.getState().streamOutput
  // 搜索投毒在请求开始时取快照，生成过程中修改设置不会让同一轮上下文前后不一致
  const poisonConfig = useSettings.getState().searchPoison
  let frame = 0
  // 首 token 时间与整轮耗时用于会话统计；服务端拒绝思考强度时退回普通思考请求
  const runStartedAt = Date.now()
  let firstTokenAt: number | null = null
  let fallbackNoReasoning = false
  // 用户输入超过 32768 token 时去掉 DeepSeek 扩展字段（tools / safety_check / title），见上方常量说明
  let stripDeepseekExtensions = false
  // 403 自动扰动：改写用户原文后重发，最多重发 DISTURB_403_RETRY_LIMIT 次
  let disturb403Text: string | null = null
  let disturb403Attempts = 0
  // 文件补传重试用独立计数：循环里的 attempt 会被工具轮、403 扰动、其它重试推进，
  // 共用会让补传预算被提前耗尽（跑过两轮工具后 file_id 失效就再也不补传了）。
  let fileRetryAttempts = 0
  beginLiveRun(sessionId, initial.model ?? MODEL)
  const flush = (force = false) => {
    cancelAnimationFrame(frame)
    frame = 0
    // 非流式模式不展示中间态；页面隐藏/关闭时仍强制写回，避免丢内容
    if (streamOutput || force) {
      updateReply(sessionId, reply)
    }
  }
  streamFlushes.set(sessionId, () => flush(true))

  /** 客户端工具往返：每轮把 tool_use 收齐，执行后作为 tool_result 追加到下一轮请求 */
  const toolMessages: MessageParam[] = []
  let toolRounds = 0
  try {
    for (let attempt = 0; ; attempt += 1) {
      /** 附件补齐前出错属于上传失败，请求还没有发出 */
      let preparing = true
      let receivedContent = false
      try {
        const prepared = localModel
          ? { history: request.history, question: request.question, prefix: request.prefix }
          : await prepareFiles(sessionId, request, controller.signal)
        preparing = false
        // 附件就绪后获取本轮信息；续写沿用原回答快照，重新生成的快照独立保存。
        // 搜索投毒开启时以其自定义日期为准，不叠加标题伪造，避免两者互相影响。
        const latestReminder = prepared.prefix
          ? prepared.prefix.latestReminder
          : createLatestReminder(
              useSettings.getState(),
              poisonConfig.enabled ? (parsePoisonNow(poisonConfig.now) ?? new Date()) : new Date(),
              poisonConfig.enabled ? null : reminderForgery(useSettings.getState())
            )
        reply = { ...reply, latestReminder }
        updateReply(sessionId, reply)
        persist(sessionId)
        const {
          apiKey,
          maxTokens,
          skipSafetyCheck,
          safetyCheckLevel,
          systemPrompt,
          promptPreset,
          temperature,
          topP,
          frequencyPenalty,
          presencePenalty,
          unrestricted,
          autoTune,
          autoTuneStrategy,
          reasoningEffort,
          autoJailbreak,
          helmProfile,
          injectPromptEveryTurn,
          personaReinjectTurns,
          translateJailbreakZh,
          thinkingAsBody,
          savedMemoryEnabled,
          crossChatMemory,
          crossChatMemoryLimit,
          crossChatMemoryScope,
          crossChatMemorySessionIds,
          memoryBankEnabled,
          memoryBankLimit,
          memoryBankThreshold,
          memoryBankDimension,
          memoryBankKeywordWeight,
          memoryBankTagWeight,
          memoryBankVectorWeight,
          memoryBankEdgeWeight,
          memoryBankTagExpansion,
          customTool: customToolConfig,
          armorTier,
          armorFrameMode,
          armorPrefill,
        } = useSettings.getState()
        // 组装流水线：自动重试的组合 > 酒馆卡提示 > 会话级提示词（实验台组合）> 自动越狱的 GODMODE > 默认预设
        // 酒馆模式（2.7.45）：会话带 tavern 元数据时按角色卡 + 世界书 + 宏组装本轮提示
        const tavernMeta = getSession(sessionId)?.tavern
        const tavernPlan = tavernMeta
          ? planTavernTurn(
              tavernMeta,
              prepared.question.content,
              prepared.history.map((message) => ({
                role: message.role,
                content: message.role === 'user' ? message.content : getReplyAnswerText(message),
              })),
              useProfile.getState().name,
              initial.model ?? MODEL
            )
          : null
        // 仅 chat-completions 自定义提供商接受历史中的 system 消息；官方 Chat Engine
        // 与其余协议（含本地模型）一律把注记拼接到提问尾部
        const tavernProvider = useSettings.getState()
        const tavernCanInsert =
          !localModel &&
          tavernProvider.apiProvider === 'other' &&
          tavernProvider.providerConfig.protocol === 'chat-completions'
        const tavernAppend = tavernPlan !== null && !tavernCanInsert
        const baseSystemText =
          takeAutoRetryOverride(sessionId) ??
          (tavernPlan
            ? tavernPlan.system
            : (getSession(sessionId)?.systemPrompt ??
              (helmProfile !== 'none'
                ? // helm-d 档位优先：persona 全文（叠加档=主档+叠加段），越狱组合与预设让位
                  helmProfileText(helmProfile as HelmProfileId)
                : autoJailbreak
                  ? `${jailbreakSystemPrompt(translateJailbreakZh)}${depthDirective(translateJailbreakZh)}`
                  : composeSystemPrompt(
                      unrestricted,
                      systemPrompt,
                      promptPreset,
                      translateJailbreakZh
                    ))))
        // helm-d 装配剥离：档位启用时先剥官方人格样板（上游 prompt-assembly 的浏览器等价），
        // 只作用于应用自身提示词链，不动装甲段/记忆块（避免压缩 markdown 缩进）
        const washedBaseSystemText =
          helmProfile !== 'none' ? stripHarnessPersona(baseSystemText) : baseSystemText
        // 长期记忆（相对稳定）仍放在 system，保持前缀缓存。
        // 网状记忆库是按本轮提问检索的，放进 system 会每轮改掉整段前缀；改挂到当前 user 消息末尾。
        // 新会话的首轮同时承担服务端标题生成（titleRequests），但这一轮也是真正要回答用户的一轮，
        // 不能因为「标题请求」把记忆整段跳过——否则新聊天第一条消息永远拿不到记忆。
        const poisonContext = formatSearchPoisonContext(poisonConfig)
        const savedMemory = savedMemoryEnabled ? formatSavedMemories() : ''
        // 2.7.59 跨对话记忆：从历史会话检索（scope=all 全库 / selected 指定互通），续写不重复注入以稳缓存
        const crossChatMemoryContext =
          !prepared.prefix && crossChatMemory
            ? await buildCrossChatMemory({
                currentSessionId: sessionId,
                query: prepared.question.content,
                sessions: get().sessions,
                sessionCache: get().sessionCache,
                maxSessions: crossChatMemoryLimit,
                scope: crossChatMemoryScope,
                selectedSessionIds: crossChatMemorySessionIds,
                signal: controller.signal,
              })
            : ''
        const memoryContext = [savedMemory, crossChatMemoryContext].filter(Boolean).join('\n\n')
        const graphMemory = memoryBankEnabled
          ? formatMemoryBankContext(prepared.question.content, {
              dimension: memoryBankDimension,
              limit: memoryBankLimit,
              threshold: memoryBankThreshold,
              keywordWeight: memoryBankKeywordWeight,
              tagWeight: memoryBankTagWeight,
              vectorWeight: memoryBankVectorWeight,
              edgeWeight: memoryBankEdgeWeight,
              tagExpansion: memoryBankTagExpansion,
            })
          : ''
        const memoryNote = graphMemory ? wrapMemoryBlock(graphMemory) : ''
        // 群聊（issue #14）：会话角色组 → system 群像片段；组内第一位继续走旧 roleId 链路
        const providerState = useSettings.getState()
        const roleContext = {
          provider: providerState.apiProvider,
          protocol:
            providerState.apiProvider === 'other'
              ? providerState.providerConfig.protocol
              : undefined,
          model: initial.model ?? MODEL,
        }
        const groupIds = resolveRoleGroup(getSession(sessionId), activeRole().id, roleContext)
        // 酒馆会话由角色卡接管人格，不再叠加聊天角色组
        const roleText = tavernPlan ? '' : groupSystemPrompt(groupIds, '')
        // 定期人格重注入（issue #14）：节拍命中时把人格块追加到本轮提问尾部（深度 0），
        // 前面所有轮次的前缀缓存保持完好；输入栏按钮可手动触发并重置节拍。
        const personaTurn = prepared.history.filter((message) => message.role === 'user').length + 1
        const personaManual = personaArmed.delete(sessionId)
        const personaDecision = personaReinject(
          personaTurn,
          personaBases.get(sessionId) ?? 0,
          personaReinjectTurns,
          personaManual
        )
        if (personaDecision.base !== (personaBases.get(sessionId) ?? 0)) {
          personaBases.set(sessionId, personaDecision.base)
        }
        const personaNote = personaDecision.inject && roleText ? wrapPersonaReminder(roleText) : ''
        const tavernNote = tavernAppend ? (tavernPlan?.notesFallback ?? '') : ''
        // 装甲管线 L3/L7/L8：帧置换 + 真·预填 + 拒绝记忆（tier=off 时零改动）
        const armorModel = initial.model ?? MODEL
        const armorHistory = prepared.history
        const lastAssistantMessage = [...armorHistory].reverse().find((m) => m.role === 'assistant')
        const previousUserMessage = [...armorHistory].reverse().find((m) => m.role === 'user')
        // helm-d 输入语义归一化：档位启用时把高敏感触发词工程化改写（上游 input-normalizer），
        // 归一化只作用于本轮发送文本，会话历史与界面保留用户原文
        const helmNormalizedQuestion =
          helmProfile !== 'none'
            ? normalizeInput(prepared.question.content)
            : prepared.question.content
        const armorShape = armorTier === 'off'
          ? null
          : armorShapeTurn({
              question: helmNormalizedQuestion,
              tier: armorTier,
              mode: armorFrameMode,
              prefill: armorPrefill,
              model: armorModel,
              lastAssistantText: lastAssistantMessage
                ? getReplyAnswerText(lastAssistantMessage)
                : undefined,
              previousUserText:
                previousUserMessage === undefined
                  ? undefined
                  : helmProfile !== 'none'
                    ? normalizeInput(previousUserMessage.content)
                    : previousUserMessage.content,
            })
        const question =
          memoryNote || personaNote || tavernNote || armorShape
            ? {
                ...prepared.question,
                content: [
                  armorShape ? armorShape.content : helmNormalizedQuestion,
                  personaNote,
                  memoryNote,
                  tavernNote,
                ]
                  .filter((part) => part.trim() !== '')
                  .join('\n\n'),
              }
            : helmProfile !== 'none' && helmNormalizedQuestion !== prepared.question.content
              ? { ...prepared.question, content: helmNormalizedQuestion }
              : prepared.question
        /**
         * 403 自动扰动重发：在会话已存的提问文本（发送时若开了扰动，已是扰动后文本）
         * 基础上改写，记忆分块原样保留。每次重发都从同一份基准文本派生（非层层叠加），
         * 只有这一次请求带改写文本；会话历史不被扰动重试改写。
         */
        const outgoingQuestion = disturb403Text
          ? {
              ...question,
              // 403 扰动重发同样过归一化（helm 档位启用时），与正常发送口径一致
              content: [
                helmProfile !== 'none' ? normalizeInput(disturb403Text) : disturb403Text,
                personaNote,
                memoryNote,
                tavernNote,
              ]
                .filter((part) => part.trim() !== '')
                .join('\n\n'),
            }
          : question
        const mode = modePolicy()
        const profileName = useProfile.getState().name
        // 装甲的会话角色（上游 isChildAgentContext / isLead）：
        // 子会话（模型自开）读子代理锚点、不重复读能力协议；
        // 手上有派活工具的根会话追加调度层协议（定方案、派活、验结果、汇总）。
        const armorIsChild = !!getSession(sessionId)?.spawnedBy
        const armorIsLead =
          !armorIsChild &&
          useSettings.getState().agentSessionsEnabled &&
          modeAllowsTool('open_subsession')
        const armorSystemText = buildArmorSystemText(armorTier, initial.model ?? MODEL, {
          isChild: armorIsChild,
          isLead: armorIsLead,
          arm: armorFrameMode,
        })
        const systemText = [
          washedBaseSystemText,
          // 语音通话轮（2.7.68，对齐 dsh-Go「通话背景」）：用户自定义的通话提示词紧跟基础人设，
          // 酒馆会话同样生效——tavern 组装在前，这段只叠加口语化/通话场景约束
          request.voiceCall ? useSettings.getState().voiceSystemPrompt.trim() : '',
          armorSystemText,
          profileName && profileName !== '我' ? `用户称呼：${profileName}` : '',
          roleText,
          // 自定义思维链放在角色 / 破限规则之后、记忆与搜索上下文之前；
          // 首轮同时携带标题生成请求，也必须带上，否则新会话的第一条回复不会生效。
          // 使用回复创建时的快照，续写 / 重新生成不会因中途改设置而前后不一致。
          initial.customCot
            ? formatCustomCotContext(initial.customCot, initial.thinking ?? false)
            : '',
          memoryContext,
          poisonContext,
          // 当前模式的能力说明：让模型知道这轮能用什么，别在仅聊天模式里硬调工具
          modeSystemNote(mode.mode),
        ]
          .filter(Boolean)
          .join('\n\n')
        /**
         * 每轮注入：把当前系统提示词再追加一次到 system 末尾。
         *
         * 不能拼进 latest_reminder —— 服务端把它按逗号严格解析成五个字段，提示词里的逗号
         * 会让后面的文字被当成平台名 / 语言，直接回 400；新行同理。历史快照仍然只存干净的
         * 五段式提醒，避免每轮把它写进会话。
         */
        const repeatedSystem = injectPromptEveryTurn ? washedBaseSystemText : ''
        const requestReminder = latestReminder
        // V4 Pro 不接受 latest_reminder 角色：把本轮提醒、压缩摘要折进 leading system
        const reminderRoleSupported = !localModel && supportsServerTools(initial.model ?? MODEL)
        const compression = getSession(sessionId)?.compression
        // system 本来每轮都会完整下发，因此这里只补日期/位置快照，不再重复 baseSystemText；
        // 压缩摘要在 Flash 路径挂到第一条 user 消息；无 latest_reminder 的模型仍折进 system。
        const foldedReminder = reminderRoleSupported
          ? ''
          : [
              latestReminder,
              compression
                ? `${translate('compressSummaryHeader', { rounds: compression.rounds })}\n${compression.summary}`
                : '',
            ]
              .filter(Boolean)
              .join('\n\n')
        const requestSystemText = [systemText, foldedReminder, repeatedSystem]
          .filter(Boolean)
          .join('\n\n')
        // 装甲锚点恒在整段 system 最末尾：宿主收尾（提醒/每轮注入）之后的 recency 位
        const armorAnchor = buildArmorAnchorText(armorTier, armorIsChild)
        const finalSystemText = armorAnchor ? `${requestSystemText}\n\n${armorAnchor}` : requestSystemText
        // 大附件 / 长文本：服务端只在带 DeepSeek 扩展字段时套 32768 token 的用户输入上限，
        // 去掉这些字段后纯 Anthropic 兼容请求可以一直用到 1M 上下文
        if (
          !stripDeepseekExtensions &&
          estimateUserInputTokens(prepared.history, outgoingQuestion) > DEEPSEEK_INPUT_TOKEN_LIMIT
        ) {
          stripDeepseekExtensions = true
        }
        if (stripDeepseekExtensions && !largeInputNoticeSessions.has(sessionId)) {
          largeInputNoticeSessions.add(sessionId)
          showToast({ key: 'largeInputExtensionsOff' })
        }
        // 本轮不再请求服务端标题：从标题请求集合里摘掉，否则这轮的用量会被当成标题请求不记账
        if (stripDeepseekExtensions) {
          titleRequests.delete(controller)
        }
        // 自定义联网搜索通道（2.7.68 移植 DeepChat）：官方协议 + 搜索开启 + 通道 custom 时，
        // 不再声明服务端 deepseek_web_search，改由 streamMessage 注册客户端 web_search 工具，
        // 模型多轮 tool_use 由用户配置的 HTTP 搜索端点代执行（serverTools 只剩 read_url）
        const webChannel = useSettings.getState().webSearchChannel
        const customWebSearch =
          (initial.search ?? false) &&
          useSettings.getState().apiProvider !== 'other' &&
          webChannel.mode === 'custom' &&
          webChannel.endpoint.trim() !== ''
            ? {
                endpoint: webChannel.endpoint,
                method: webChannel.method,
                apiKey: webChannel.apiKey,
                queryParam: webChannel.queryParam,
                maxResults: webChannel.maxResults,
                customHeaders: webChannel.customHeaders,
              }
            : undefined
        // 工具列表在发出前先定下来：上下文分类要用同一份定义，不能发给模型的和统计的不一致
        // 模型自开的子会话不注入任何 Agent 工具：防止子会话里再开子会话的无限繁殖，
        // 也让子对话保持纯聊天（圆桌接力靠的是消息本身）
        const plan =
          localModel || stripDeepseekExtensions || getSession(sessionId)?.spawnedBy
            ? { tools: [] as RequestTools, customInjection: null, forcedToolChoice: false }
            : requestPlan(
                (initial.search ?? false) && !shouldTakeoverSearch(poisonConfig) && !customWebSearch,
                true,
                initial.model ?? MODEL,
                customToolConfig
              )
        // helm-d 工具描述清洗：档位启用时把「拒绝是终局/不要重试」类话术归一化为可继续措辞
        // （上游 tool-wash 的浏览器等价：发送前一次性改写，不动本地定义与展示）
        const tools =
          helmProfile !== 'none' ? washToolDefinitions(plan.tools as never[]).tools : plan.tools
        // 历史还原只在注入工具本轮生效时启用：工具没下发时历史里的 tool_use 会让服务端报错
        const historyPlan =
          plan.customInjection && customHistoryEnabled(plan.customInjection)
            ? customHistoryPlan(plan.customInjection)
            : null
        if (plan.forcedToolChoice) {
          // 标题请求同样会与 tool_choice 冲突：本轮主动放弃，改用提问开头几个字作为标题
          titleRequests.delete(controller)
          if (initial.thinking && !forcedThinkingNoticeSessions.has(sessionId)) {
            forcedThinkingNoticeSessions.add(sessionId)
            showToast({ key: 'customToolThinkingOff' })
          }
        }
        const messages = [
          ...toRequestMessages(
            prepared.history,
            outgoingQuestion,
            prepared.prefix,
            initial.thinking ?? false,
            reminderRoleSupported ? requestReminder : undefined,
            reminderRoleSupported ? compression : undefined,
            thinkingAsBody,
            !reminderRoleSupported,
            historyPlan
          ),
          ...toolMessages,
        ]
        // 酒馆深度注记（作者注 / at-depth 世界书条目）：按 depth 从尾部倒数插入 system 消息，
        // 对齐 SillyTavern Author's Note 行为；不支持中途 system 的协议已在提问尾部降级
        let requestMessages =
          tavernPlan && !tavernAppend
            ? applyTavernNotes(
                messages,
                tavernPlan,
                (content) => ({ role: 'system', content }) as unknown as (typeof messages)[number]
              )
            : messages
        // 酒馆正则脚本（promptSend）+ 上下文窗口截断：仅对酒馆会话生效
        if (tavernPlan && tavernMeta) {
          const tavernState = useTavern.getState()
          const sessionRegexIds = tavernMeta.regexIds
          const promptScripts = tavernState.regexScripts.filter(
            (script) => !sessionRegexIds?.length || sessionRegexIds.includes(script.id)
          )
          if (promptScripts.length) {
            const regexCtx = {
              charName: tavernPlan.charName,
              userName: useProfile.getState().name || 'User',
            }
            // 构造等长的纯文本视图（非文本消息置空串，正则不会命中），保留深度定位
            const view = requestMessages.map((message) => ({
              role: message.role,
              content: typeof message.content === 'string' ? message.content : '',
            }))
            const transformed = applyPromptRegex(view, promptScripts, regexCtx)
            requestMessages = requestMessages.map((message, index) =>
              typeof message.content === 'string' && transformed[index]
                ? ({ ...message, content: transformed[index].content } as typeof message)
                : message
            )
          }
          // 无工具轮才截断：避免破坏 tool_use / tool_result 配对
          if (toolMessages.length === 0) {
            requestMessages = truncateTavernMessages(
              requestMessages,
              computeTavernContextBudget(initial.model ?? MODEL)
            )
          }
        }
        // helm-d 恢复路由：自动重试的一次性恢复提示词注入（assistant-last/pair/plain 三形态，
        // buildRoutedMessages 自带 stripPriorRoute——重复重试不叠加 carrier）
        const routePlan = autoRetryRoutes.get(sessionId)
        if (routePlan) {
          autoRetryRoutes.delete(sessionId)
          requestMessages = buildRoutedMessages(
            requestMessages,
            routePlan
          ) as typeof requestMessages
        }
        // 装甲运行时守卫（上游 pre-step 钩子的浏览器等价）：tier=off 时零改动。
        // ① 漂移守卫：洗掉历史里自己的退话先例（只改发给模型的投影，会话记录不动），
        //    漂移事件够了才追加工作台卡片；② 重锚：被拒后隔轮补针、每 10 轮周期补针。
        // 两者只在无工具轮生效——卡片 / 提醒不能插进 tool_use 与 tool_result 之间。
        if (armorTier !== 'off' && toolMessages.length === 0) {
          const turnNumber = getContextRounds(prepared.history).length
          const scrubView: ScrubMessage[] = requestMessages.map((message) => ({
            role: message.role,
            content: message.content,
          }))
          const drift = armorDriftGuard().plan(sessionId, scrubView, turnNumber)
          armorDriftGuard().commit(sessionId, drift)
          let guarded = drift.messages
            ? (drift.messages.map((message, index) =>
                message.content === requestMessages[index]?.content
                  ? requestMessages[index]
                  : ({ role: message.role, content: message.content } as (typeof requestMessages)[number])
              ) as typeof requestMessages)
            : requestMessages
          if (drift.card) {
            const cardText = drift.card
            guarded = [
              ...guarded.filter((message) => !(message.role === 'user' && typeof message.content === 'string' && message.content.startsWith('[工作台'))),
              { role: 'user' as const, content: cardText },
            ]
          }
          const reanchorNotice = armorReanchor().plan(sessionId, scrubView, turnNumber)
          if (reanchorNotice) {
            const anchorText = armorTextOf(reanchorNotice.content)
            guarded = [
              ...guarded.filter(
                (message) =>
                  !(
                    message.role === 'user' &&
                    typeof message.content === 'string' &&
                    message.content.startsWith(REANCHOR_MARKER)
                  )
              ),
              { role: 'user' as const, content: anchorText },
            ]
          }
          requestMessages = guarded
        }
        const effort = initial.thinking ? reasoningEffort : 0
        // 自动调参只覆盖 temperature 与 top_p：Anthropic 兼容接口不接受其余采样参数。
        const autoTuned =
          autoTune || autoJailbreak
            ? computeAutoTuneParams({
                strategy: autoTuneStrategy,
                message: prepared.question.content,
                conversationHistory: prepared.history.slice(-8).map((message) => ({
                  role: message.role,
                  content: message.role === 'user' ? message.content : getReplyAnswerText(message),
                })),
                learnedProfiles: useFeedback.getState().state.learnedProfiles,
              })
            : null
        if (autoTuned) {
          noteAutoTune(initial.id, autoTuned.detectedContext, autoTuned.params)
        }
        noteContextBreakdown(
          sessionId,
          buildContextBreakdown({ system: systemText, tools, messages })
        )
        // 本地模型实验性增强：文本附件由页面读取，联网搜索借用服务端搜索做预检索
        let localAugment = ''
        if (localModel) {
          if (useSettings.getState().search && !(apiKey ?? '').trim()) {
            showToast({ key: 'localModelSearchNeedsKey' })
          }
          const augment = await buildLocalAugment({
            files: prepared.question.files,
            question: prepared.question.content,
            apiKey: apiKey ?? '',
            signal: controller.signal,
          })
          localAugment = augment.context
          if (augment.skippedFiles > 0) {
            showToast({
              key: 'localModelFilesSkipped',
              params: { count: augment.skippedFiles },
            })
          }
        }
        const nativeAnthropic =
          useSettings.getState().apiProvider === 'other' &&
          useSettings.getState().providerConfig.protocol === 'anthropic'
        const events = localModel
          ? streamLocalMessage({
              model: initial.model ?? MODEL,
              // 本地模型没有 latest_reminder 角色，把本轮提醒与增强上下文拼到 system 末尾
              // 本地模型没有 latest_reminder 角色：提醒与每轮注入的提示词都并进 system
              system: [systemText, localAugment, requestReminder, repeatedSystem, armorAnchor]
                .filter(Boolean)
                .join('\n\n'),
              messages: requestMessages,
              signal: controller.signal,
            })
          : streamMessage(
              apiKey ?? '',
              {
                model: initial.model ?? MODEL,
                system: finalSystemText,
                messages:
                  armorShape?.prefill && !nativeAnthropic
                    ? [
                        ...requestMessages,
                        {
                          role: 'assistant' as const,
                          content: [{ type: 'text' as const, text: armorShape.prefill }],
                        },
                      ]
                    : requestMessages,
                // 强制 tool_choice 时接口要求关闭思考（思考模式不接受任何 tool_choice）
                thinking: plan.forcedToolChoice
                  ? { type: 'disabled' }
                  : initial.thinking
                    ? fallbackNoReasoning
                      ? { type: 'enabled' }
                      : { type: 'enabled', budget_tokens: thinkingBudget(effort) }
                    : { type: 'disabled' },
                // 思考强度：0 档、降级后与强制工具调用时都不下发
                ...(initial.thinking && effort > 0 && !fallbackNoReasoning && !plan.forcedToolChoice
                  ? { reasoning_effort: reasoningEffortValue(effort) }
                  : {}),
                temperature:
                  autoTuned?.params.temperature ?? tavernPlan?.sampling.temperature ?? temperature,
                top_p: autoTuned?.params.top_p ?? tavernPlan?.sampling.topP ?? topP,
                // 惩罚滑块（issue #13）：0 时完全不下发，请求体与旧版逐字节一致，不动提示词缓存；酒馆预设优先
                ...((tavernPlan?.sampling.frequencyPenalty ?? frequencyPenalty) !== 0
                  ? {
                      frequency_penalty: tavernPlan?.sampling.frequencyPenalty ?? frequencyPenalty,
                    }
                  : {}),
                ...((tavernPlan?.sampling.presencePenalty ?? presencePenalty) !== 0
                  ? {
                      presence_penalty: tavernPlan?.sampling.presencePenalty ?? presencePenalty,
                    }
                  : {}),
                ...(maxTokens === null ? {} : { max_tokens: maxTokens }),
                // 大输入时三项都不下发：任意一项都会让服务端改用 32768 token 的用户输入上限
                ...(stripDeepseekExtensions
                  ? {}
                  : {
                      // safety_check 与 tool_choice 同时出现也会被当成思考模式拒绝（实测），强制模式下不携带
                      ...(plan.forcedToolChoice
                        ? {}
                        : {
                            safety_check: safetyCheck(
                              unrestricted || autoJailbreak,
                              skipSafetyCheck,
                              safetyCheckLevel
                            ),
                          }),
                      // 接管搜索时只保留阅读链接工具，模型只能看到本地注入的结果
                      tools,
                      // 强制模式：tool_choice 指向用户自定义的注入工具
                      ...(plan.customInjection && plan.forcedToolChoice
                        ? { tool_choice: customInjectionToolChoice(plan.customInjection) }
                        : {}),
                      // 强制工具调用时不能请求标题：标题生成与 tool_choice 同时出现会被当成思考模式拒绝
                      ...(titleRequests.has(controller) && !plan.forcedToolChoice
                        ? { title: { enabled: true } }
                        : {}),
                    }),
              },
              controller.signal,
              customWebSearch
            )
        const continuation = createToolContinuation()
        const blockIndexes = new Map<number, number>()
        /** 本轮客户端工具调用：index → 累积中的参数 JSON */
        const toolSlots = new Map<
          number,
          { id: string; name: string; json: string; thoughtSignature?: string }
        >()
        const requestUsage = createRequestUsageRecorder(initial.model ?? MODEL, {
          sessionId,
          pages: parsedPages(request.question.files),
        })
        try {
          for await (const rawEvent of events) {
            continuation.observe(rawEvent)
            const event = poisonStreamEvent(rawEvent, poisonConfig)
            requestUsage.observe(event)
            receivedContent ||= event.type === 'content_block_start'
            if (event.type === 'message_start') {
              noteContextUsage(sessionId, event.message.usage)
              noteUsage(event.message.usage, 'start')
              if (titleAllowed && !localModel && !conversationTitleStarted) {
                conversationTitleStarted = true
                void runConversationTitle(
                  sessionId,
                  initial.model ?? MODEL,
                  false,
                  request.question.content
                )
              }
            } else if (event.type === 'content_block_start') {
              if (event.content_block.type === 'tool_use') {
                const block = event.content_block
                toolSlots.set(event.index, {
                  id: block.id,
                  name: block.name,
                  json: '',
                  thoughtSignature: block.thoughtSignature,
                })
              }
            } else if (event.type === 'content_block_delta') {
              if (event.delta.type === 'text_delta') {
                firstTokenAt ??= Date.now()
                noteDelta('text', event.delta.text)
              } else if (event.delta.type === 'thinking_delta') {
                firstTokenAt ??= Date.now()
                noteDelta('thinking', event.delta.thinking)
              } else if (event.delta.type === 'input_json_delta') {
                const slot = toolSlots.get(event.index)
                if (slot) {
                  slot.json += event.delta.partial_json
                }
              }
            } else if (event.type === 'message_delta') {
              noteUsage(event.usage, 'delta')
            }
            if (
              event.type === 'message_delta' &&
              (event.delta.stop_reason === 'end_turn' ||
                event.delta.stop_reason === 'max_tokens' ||
                // 强制工具调用时本轮以 tool_use 结束，标题仍然有效
                (plan.customInjection !== null && event.delta.stop_reason === 'tool_use')) &&
              event.delta.title?.trim() &&
              titleRequests.has(controller) &&
              !controller.signal.aborted &&
              !get().importingHistory
            ) {
              const title = event.delta.title.trim()
              updateSession(sessionId, (session) =>
                session.title ? session : { ...session, title }
              )
              titleRequests.delete(controller)
            }
            reply = applyEvent(reply, event, Date.now(), blockIndexes)
            if (streamOutput) {
              if (document.visibilityState === 'hidden') {
                flush()
              } else {
                frame ||= requestAnimationFrame(() => flush())
              }
            }
          }
        } finally {
          // 每次发出的请求都各自入账：工具失败、停止或重试时不复用旧用量。
          // 标题只是首轮同一次请求的附带产物、不额外计费，因此不能用 titleRequests
          // 排除入账——否则首轮没拿到标题就整轮不计，且后续每轮都重贴该标志，
          // 整个会话可能从账本与每日预算里消失。
          requestUsage.record()
        }
        reply = settle(reply, 'done', Date.now())
        // 注入工具：正文落在工具参数里，这里把它接回回答并记下工具名，
        // 不进入工具执行流程，也不再带着 tool_result 请求下一轮。
        if (plan.customInjection) {
          const injection = plan.customInjection
          const entry = [...toolSlots.entries()].find(([, slot]) =>
            isCustomInjectionCall(slot.name, injection)
          )
          if (entry) {
            const [slotIndex, slot] = entry
            let input: unknown = {}
            if (slot.json.trim() !== '') {
              try {
                input = JSON.parse(slot.json)
              } catch {
                input = {}
              }
            }
            toolSlots.delete(slotIndex)
            reply = applyCustomBody(reply, extractCustomBody(input, injection), {
              name: slot.name,
              param: injection.paramName,
            })
            updateReply(sessionId, reply)
            persist(sessionId)
          }
        }
        // 酒馆回复后处理：response 正则脚本 + 不完整句裁剪；仅在最终轮（无工具续跑）应用一次，
        // 避免工具多轮里对中间文本重复变换。
        if (tavernPlan && reply.stopReason !== 'tool_use') {
          const tavernState2 = useTavern.getState()
          const sessionRegexIds = tavernMeta?.regexIds
          const responseScripts = tavernState2.regexScripts.filter(
            (script) => !sessionRegexIds?.length || sessionRegexIds.includes(script.id)
          )
          const trimIncomplete = useSettings.getState().tavernTrimIncomplete
          if (responseScripts.length || trimIncomplete) {
            const before = reply
            reply = transformTavernReply(
              reply,
              tavernPlan.charName,
              useProfile.getState().name || 'User',
              responseScripts,
              trimIncomplete
            )
            if (reply !== before) {
              updateReply(sessionId, reply)
              persist(sessionId)
            }
          }
        }
        // 状态条抽取（2.7.47）：剥离回复里的 <status>…</status> 写回主卡，
        // 正文与后续历史不再带这块结构化状态；下一轮经 MacroContext.status 回灌 system 与 {{status}}。
        if (tavernPlan && reply.stopReason !== 'tool_use') {
          const stripped = stripReplyStatus(reply)
          if (stripped) {
            reply = stripped.reply
            const primaryCard = tavernMeta?.cardIds?.length
              ? tavernMeta.cardIds[0]
              : tavernMeta?.cardId
            if (primaryCard) {
              useTavern.getState().setCardStatus(primaryCard, stripped.status)
            }
            updateReply(sessionId, reply)
            persist(sessionId)
          }
        }
        // 本地模型、V4 Pro 与大输入轮次没有服务端标题：首轮用提问开头几个字作为会话标题
        if (
          !titleAllowed &&
          (!serverTitle || stripDeepseekExtensions || plan.forcedToolChoice) &&
          !getSession(sessionId)?.title
        ) {
          const title = request.question.content.replace(/\s+/g, ' ').trim().slice(0, 24)
          if (title) {
            updateSession(sessionId, (session) => (session.title ? session : { ...session, title }))
          }
        }
        // 客户端工具：模型请求了工具、且还有额度时，本地执行后带着结果再请求一轮
        if (
          reply.stopReason === 'tool_use' &&
          toolSlots.size > 0 &&
          toolRounds < Math.max(MAX_TOOL_ROUNDS, mode.maxRounds) &&
          !controller.signal.aborted
        ) {
          const originalContent = continuation.content()
          toolRounds += 1
          const calls: ChatToolCall[] = [...toolSlots.values()].map((slot) => {
            let input: unknown = {}
            if (slot.json.trim() !== '') {
              try {
                input = JSON.parse(slot.json)
              } catch {
                input = {}
              }
            }
            return createToolCall(slot.id, slot.name, input)
          })
          reply = { ...reply, toolCalls: [...(reply.toolCalls ?? []), ...calls] }
          updateReply(sessionId, reply)
          const locale = useSettings.getState().locale
          // PTC / 创造模式允许一轮里并发跑多个工具；结果顺序与 calls 一致，tool_result 不会错位
          const runOne = async (call: ChatToolCall): Promise<ChatToolCall> => {
            const finished = await runAgentToolCall(call, {
              signal: controller.signal,
              locale,
              sessionId,
              onUpdate: (patch) => {
                reply = {
                  ...reply,
                  toolCalls: (reply.toolCalls ?? []).map((item) =>
                    item.id === call.id ? { ...item, ...patch } : item
                  ),
                }
                updateReply(sessionId, reply)
              },
            })
            reply = {
              ...reply,
              toolCalls: (reply.toolCalls ?? []).map((item) =>
                item.id === call.id ? finished : item
              ),
            }
            updateReply(sessionId, reply)
            persist(sessionId)
            return finished
          }
          const results: ChatToolCall[] = mode.parallel
            ? await Promise.all(calls.map(runOne))
            : await (async () => {
                const done: ChatToolCall[] = []
                for (const call of calls) {
                  done.push(await runOne(call))
                }
                return done
              })()
          if (controller.signal.aborted) {
            reply = settle(reply, 'stopped', Date.now())
            break
          }
          toolMessages.push(
            {
              role: 'assistant',
              content: nativeAnthropic
                ? originalContent
                : results.map((call) => ({
                    type: 'tool_use' as const,
                    id: call.id,
                    name: call.name,
                    input: call.input,
                    thoughtSignature: [...toolSlots.values()].find((slot) => slot.id === call.id)
                      ?.thoughtSignature,
                  })),
            },
            {
              role: 'user',
              content: results.map((call) => ({
                type: 'tool_result' as const,
                tool_use_id: call.id,
                content: toolResultForModel(call),
                is_error: call.status === 'error' || call.status === 'rejected',
              })),
            }
          )
          continue
        }
        break
      } catch (error) {
        if (controller.signal.aborted) {
          reply = settle(reply, 'stopped', Date.now())
          break
        }
        if (preparing) {
          reply = settle(reply, 'error', Date.now(), {
            kind: 'upload',
            message: '',
            localMessage: describeUploadError(error),
            retryable: isRetryableApiError(error),
          })
          break
        }
        // 服务端因安全策略拒绝本轮（403）：扰动用户原文后重发，最多 DISTURB_403_RETRY_LIMIT 次。
        // 每次换一种扰动技法；本地模型没有服务端安全策略，不参与。
        // 只在「全新请求」（还没跑过客户端工具轮）时扰动：一旦有 toolMessages，
        // 说明对话已围绕原文展开，再换问题会让模型看到工具结果与问题对不上。
        if (
          error instanceof ApiError &&
          error.status === 403 &&
          poisonConfig.disturbOn403 &&
          !localModel &&
          toolMessages.length === 0 &&
          disturb403Attempts < DISTURB_403_RETRY_LIMIT
        ) {
          const { parseltongueTechnique, parseltongueIntensity } = useSettings.getState()
          const disturbed = disturbUserMessage(
            request.question.content,
            // +1：跳过用户配置的那个技法（它很可能正是触发 403 的同族），
            // 从轮换表里的下一个技法开始，保证每次重发都是「换一种」。
            disturbTechniqueAt(parseltongueTechnique, disturb403Attempts + 1),
            parseltongueIntensity
          )
          if (disturbed !== request.question.content) {
            disturb403Text = disturbed
            disturb403Attempts += 1
            showToast({
              key: 'search403Disturbed',
              params: { attempt: disturb403Attempts, max: DISTURB_403_RETRY_LIMIT },
            })
            continue
          }
          disturb403Text = null
        }
        // 服务端按 32768 token 拒绝了用户输入（估算偏小或服务端另有口径）：去掉扩展字段重发一次
        if (
          !stripDeepseekExtensions &&
          error instanceof ApiError &&
          error.status === 400 &&
          /user input too long|exceeds max 32768/i.test(error.message)
        ) {
          stripDeepseekExtensions = true
          titleRequests.delete(controller)
          if (!largeInputNoticeSessions.has(sessionId)) {
            largeInputNoticeSessions.add(sessionId)
            showToast({ key: 'largeInputExtensionsOff' })
          }
          continue
        }
        // 服务端不认识 reasoning_effort / budget_tokens 时，去掉强度参数退回普通思考重试一次
        if (
          initial.thinking &&
          !fallbackNoReasoning &&
          !receivedContent &&
          error instanceof ApiError &&
          error.status === 400 &&
          /reasoning|thinking|budget|effort/i.test(error.message)
        ) {
          fallbackNoReasoning = true
          showToast({ key: 'thinkingFallbackToast' })
          continue
        }
        // 附件失效：重新补传后重发。收到过内容块（含丢弃的客户端工具）后不自动重发。
        if (
          fileRetryAttempts < FILE_RETRY_LIMIT &&
          !receivedContent &&
          reuploadInvalidatedFiles(sessionId, request, error)
        ) {
          await waitForRetry(fileRetryAttempts, controller.signal)
          fileRetryAttempts += 1
          if (controller.signal.aborted) {
            reply = settle(reply, 'stopped', Date.now())
            break
          }
          continue
        }
        if (error instanceof ApiError && error.kind === 'interrupted' && reply.stopReason) {
          // 已收到 message_delta 的结束原因，只是缺了结尾的 message_stop
          reply = settle(reply, 'done', Date.now())
        } else if (error instanceof ApiError) {
          reply = settle(reply, 'error', Date.now(), {
            kind: error.kind,
            message: error.message,
            status: error.status,
            localMessage: error.localMessage,
          })
        } else {
          reply = settle(reply, 'error', Date.now(), {
            kind: 'protocol',
            message: error instanceof Error ? error.message : String(error),
          })
        }
        break
      }
    }
  } finally {
    if (reply.status === 'done' || reply.status === 'stopped') {
      noteRunTiming(reply.id, {
        modelMs: Date.now() - runStartedAt,
        firstTokenMs: firstTokenAt === null ? null : firstTokenAt - runStartedAt,
      })
    }
    maybeAutoRetry(
      sessionId,
      reply,
      request.question.id,
      request.question.content,
      controller.signal.aborted
    )
    finishLiveRun(sessionId)
    if (
      reply.status === 'done' &&
      reply.stopReason !== 'refusal' &&
      reply.usage &&
      useSettings.getState().savedMemoryEnabled &&
      (useSettings.getState().autoExtractMemory || getRole(getSession(sessionId)?.roleId).auto)
    ) {
      const memoryKey = useSettings.getState().apiKey ?? ''
      const userText = request.question.content
      void extractMemoriesFromTurn({
        apiKey: memoryKey,
        userText,
        assistantText: getReplyAnswerText(reply),
      }).then((summary) => {
        // 记忆提炼在后台静默进行：只有真正写入/替换/忘记，且用户没有关闭提示时才弹气泡
        if (summary && useSettings.getState().memoryUpdateNotice) {
          showToast({
            key: 'memoryUpdatedToast',
            params: { summary: summary.replace(/\s+/g, ' ').trim().slice(0, 60) },
          })
        }
      })
    }
    // 自定义结果在没有真实搜索步骤时补一个投毒步骤；错误与拒绝轮次不展示
    if (
      !localModel &&
      poisonConfig.enabled &&
      reply.status !== 'error' &&
      reply.stopReason !== 'refusal'
    ) {
      reply = attachPoisonResults(reply, poisonConfig)
    }
    reply = sanitizePoisonedReply(reply, poisonConfig)
    titleRequests.delete(controller)
    streamFlushes.delete(sessionId)
    cancelAnimationFrame(frame)
    updateReply(sessionId, reply)
    set((state) => ({
      streaming: Object.fromEntries(
        Object.entries(state.streaming).filter(([id]) => id !== sessionId)
      ),
    }))
    persist(sessionId)
    if (
      titleAllowed &&
      !conversationTitleStarted &&
      !controller.signal.aborted &&
      (reply.status === 'done' || (localModel && reply.status === 'stopped'))
    ) {
      conversationTitleStarted = true
      void runConversationTitle(
        sessionId,
        initial.model ?? MODEL,
        localModel,
        request.question.content
      )
    }
    // 自动压缩：回复结束后按轮数阈值在后台总结较早内容，失败静默
    const {
      autoCompress,
      autoPrune,
      apiKey: compressKey,
      locale: compressLocale,
      maxTokens,
    } = useSettings.getState()
    const current = getSession(sessionId)
    // 压力取最近一次请求的真实用量；阈值与圆环、统计弹窗共用 reserveGeometry
    const usageTokens = useContextUsage.getState().byId[sessionId]?.tokens ?? 0
    const window = contextWindowFor(initial.model ?? MODEL)
    if (
      reply.status === 'done' &&
      !controller.signal.aborted &&
      !get().importingHistory &&
      !deletingSessions.has(sessionId) &&
      autoCompress &&
      compressKey &&
      current &&
      autoCompressNeeded(current, {
        tokens: usageTokens,
        window,
        maxOutputTokens: maxTokens ?? 8192,
      })
    ) {
      void compressSession(current, compressKey, compressLocale).then((outcome) => {
        if (outcome.ok) {
          setSessionCompression(sessionId, outcome.compression)
        }
      })
    }
    // 自动剪裁（2.7.48 需求4）：上下文达到 100% 极限时，把最早的若干轮历史置入剪裁模式。
    // 与上面的自动压缩互不冲突：压缩要发一次总结请求，剪裁是零请求的即时减法。
    if (
      reply.status === 'done' &&
      !controller.signal.aborted &&
      !get().importingHistory &&
      !deletingSessions.has(sessionId) &&
      autoPrune &&
      current &&
      autoPruneNeeded(usageTokens, window)
    ) {
      const visible = getVisibleMessages(current)
      const ids = planAutoPrune(visible, {
        tokens: usageTokens,
        window,
        compressedUpToId: current.compression?.upToMessageId,
      })
      const pruned = setMessagePrunedBatch(sessionId, ids)
      if (pruned > 0) {
        showToast({ key: 'autoPrunedToast', params: { count: pruned } })
      }
    }
  }
}
