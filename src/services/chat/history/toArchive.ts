import type { ServerToolUseBlock } from '../../api/types.js'
import { getVisibleMessages, normalizeSession } from '../branches.js'
import { describeReply } from '../describe.js'
import { hasReplyContent } from '../reply.js'
import type { AssistantMessage, Message, ReplyBlock, Session, UserMessage } from '../types.js'
import type { SessionTavern } from '../../tavern/types.js'
import { fail } from './errors.js'
import type {
  ArchivedSwipes,
  ArchivedTavern,
  ChatMessage,
  ChatMessageStatus,
  FileEntry,
  Fragment,
  SessionFile,
  SessionIndexEntry,
} from './format.js'

/** 返回图片原件在 ZIP 里的条目名；无原件或非图片附件返回 null，仅导出元数据。 */
export type ExportImage = (file: { id: string; name: string; isImage: boolean }) => string | null

const iso = (ms: number) => new Date(ms).toISOString()

/** 来源日期可能是任意格式的原始字符串，无法解析时不导出。 */
const isoOrNull = (value: string | null) => {
  const ms = value === null ? NaN : Date.parse(value)
  return Number.isFinite(ms) ? iso(ms) : null
}

const userFragments = (message: UserMessage, exportImage: ExportImage): Fragment[] => {
  const files = message.files.map((file): FileEntry => {
    const isImage = file.isImage
    return {
      id: file.id,
      file_name: file.name,
      file_size: file.size,
      token_usage: null,
      inserted_at: iso(message.createdAt),
      export_path: exportImage({ id: file.id, name: file.name, isImage }),
      is_image: isImage,
      width: null,
      height: null,
    }
  })
  return [
    ...(files.length > 0 ? [{ type: 'FILE' as const, files }] : []),
    { type: 'REQUEST', content: message.content },
  ]
}

const toolFragment = (tool: ServerToolUseBlock, result: ReplyBlock | undefined): Fragment[] => {
  const { input } = tool
  if (input.action === 'search') {
    const items = result?.type === 'web_search_tool_result' ? result.content : []
    return [
      {
        type: 'TOOL_SEARCH',
        queries: input.queries,
        status:
          result?.type !== 'web_search_tool_result'
            ? 'WIP'
            : items.some((item) => item.type === 'web_search_tool_result_error')
              ? 'FAILED'
              : 'FINISHED',
        results: items.flatMap((item) =>
          item.type === 'web_search_result'
            ? [
                {
                  url: item.url,
                  title: item.title,
                  snippet: item.snippet,
                  published_at: isoOrNull(item.page_age),
                  site_name: item.site_name,
                  site_icon: item.site_icon ?? null,
                },
              ]
            : []
        ),
      },
    ]
  }
  // 成功结果的 URL / 标题用于展示，加密页面签名原样保存供后续请求恢复上下文。
  if (input.action === 'read_link') {
    return result?.type === 'web_fetch_tool_result' &&
      result.kind === 'read_link' &&
      result.content.type === 'web_fetch_result' &&
      result.signature?.trim()
      ? [
          {
            type: 'READ_LINK',
            results: [
              {
                ...(result.content.url || input.url
                  ? { url: result.content.url || input.url }
                  : {}),
                title: result.content.content.title,
                signature: result.signature,
              },
            ],
          },
        ]
      : []
  }
  const content = result?.type === 'web_fetch_tool_result' ? result.content : undefined
  const page = content?.type === 'web_fetch_result' ? content : undefined
  const status = !content ? 'WIP' : page ? 'FINISHED' : 'FAILED'
  if (input.action === 'find_in_page') {
    return [{ type: 'TOOL_FIND', status, pattern: input.pattern }]
  }
  return [
    {
      type: 'TOOL_OPEN',
      status,
      url: input.url || page?.url || null,
      title: page?.content.title ?? null,
      snippet: page ? '' : null,
      site_name: null,
      published_at: page ? isoOrNull(page.published_at) : null,
    },
  ]
}

/**
 * 内容块按顺序转换为片段：相邻同类正文合并，服务端模板保留 TEMPLATE_RESPONSE；
 * 引用改由正文外的来源表示，不写入标记；
 * 本轮调用过联网能力时，剥除模型原样输出的 [citation:N]。
 */
const assistantFragments = (message: AssistantMessage): Fragment[] => {
  const { blocks } = message
  // issue #22：多候选回复以当前选中的候选为准写出正文。
  // 界面显示的正文读的是文本块，swipeIndex 只决定「第几个」；两者不一致时归档以选中的为准，
  // 保证导入后正文与候选下标对得上。没有候选时保持原样。
  const selectedSwipe =
    message.swipes && message.swipes.length > 1
      ? message.swipes[swipeIndexOf(message)]
      : undefined
  // 只替换第一个正文段：候选是一整条回复，后面的文本段（如工具步骤之间的说明）保持原样。
  let replacedBody = selectedSwipe === undefined
  const results = new Map<string, ReplyBlock>()
  for (const block of blocks) {
    if (block.type === 'web_search_tool_result' || block.type === 'web_fetch_tool_result') {
      results.set(block.tool_use_id, block)
    }
  }
  const usedWeb = blocks.some((block) => block.type === 'server_tool_use')
  const fragments: Fragment[] = []
  let response: { type: 'RESPONSE' | 'TEMPLATE_RESPONSE'; content: string } | undefined
  for (const block of blocks) {
    if (block.type === 'text') {
      const type = block.isTemplate ? 'TEMPLATE_RESPONSE' : 'RESPONSE'
      if (!response || response.type !== type) {
        response = { type, content: '' }
        fragments.push(response)
      }
      const useSwipe = !block.isTemplate && !replacedBody && selectedSwipe !== undefined
      if (useSwipe) {
        replacedBody = true
      }
      const text = useSwipe ? selectedSwipe : block.text
      response.content += usedWeb ? text.replace(/\[citation:\d+\]/g, '') : text
      continue
    }
    const converted: Fragment[] =
      block.type === 'thinking'
        ? block.thinking
          ? [
              {
                type: 'THINK',
                content: block.thinking,
                elapsed_secs:
                  block.elapsedSeconds ??
                  (block.startedAt === undefined || block.endedAt === undefined
                    ? null
                    : (block.endedAt - block.startedAt) / 1000),
              },
            ]
          : []
        : block.type === 'server_tool_use'
          ? toolFragment(block, results.get(block.id))
          : []
    if (converted.length > 0) {
      fragments.push(...converted)
      response = undefined
    }
  }
  // 错误、拒绝提示作为模板保存，导入后仍不进上下文。
  // 正常空回复不补造提示。
  // 已有的模板直接沿用，避免反复导入导出时重复追加提示。
  const hasTemplate = blocks.some((block) => block.type === 'text' && block.isTemplate)
  if (
    (message.status === 'error' && message.error) ||
    // 防撤回保留了正文时不写拒绝模板，否则导入后会被当成拒绝回复再次清空。
    (!hasTemplate && message.stopReason === 'refusal' && !hasReplyContent(message))
  ) {
    const notice = describeReply(message)
    if (notice) {
      fragments.push({ type: 'TEMPLATE_RESPONSE', content: notice.text })
    }
  }
  return fragments
}

const replyStatus = (message: AssistantMessage): ChatMessageStatus => {
  const { status, stopReason } = message
  if (stopReason === 'refusal') {
    // 防撤回保留了正文时按正常结束导出，导入后内容仍然可见、仍可进入上下文。
    return hasReplyContent(message) ? 'FINISHED' : 'CONTENT_FILTER'
  }
  switch (status) {
    case 'done':
      return stopReason === 'max_tokens' ? 'INCOMPLETE' : 'FINISHED'
    case 'stopped':
      return 'INCOMPLETE'
    case 'error':
      return 'FAILED'
    default:
      return 'WIP'
  }
}

/** 最近一次请求的输入（含缓存）与输出之和，即这一条结束时的上下文 token。 */
const contextTokens = ({ usage }: AssistantMessage) =>
  usage
    ? usage.input_tokens +
      usage.cache_creation_input_tokens +
      usage.cache_read_input_tokens +
      usage.output_tokens
    : 0

/** 消息按父节点优先重新编号为 1…n，保证 parent_id 小于 id。 */
const numberMessages = (messages: Message[]) => {
  const byId = new Map(messages.map((message) => [message.id, message]))
  const ids = new Map<string, number>()
  const ordered: Message[] = []
  const visit = (message: Message, depth: number) => {
    if (ids.has(message.id)) {
      return
    }
    if (message.parentId) {
      const parent = byId.get(message.parentId)
      // 父节点缺失或成环时数据已损坏。
      visit(parent && depth < messages.length ? parent : fail('backupInvalidBranches'), depth + 1)
    }
    ids.set(message.id, ordered.push(message))
  }
  messages.forEach((message) => visit(message, 0))
  return { ordered, ids }
}

/** 当前选中的候选下标，钳在候选范围内；与界面显示候选时的取法一致。 */
const swipeIndexOf = (message: AssistantMessage): number => {
  const total = message.swipes?.length ?? 0
  return Math.min(Math.max(message.swipeIndex ?? 0, 0), Math.max(total - 1, 0))
}

/**
 * 酒馆多候选回复（issue #22）：全部候选与当前选中的下标随消息导出。
 * 没有候选或只有一个时不写，与普通回复的归档完全一致。
 */
const swipesOf = (message: AssistantMessage): ArchivedSwipes | undefined => {
  const swipes = message.swipes?.filter((text) => typeof text === 'string') ?? []
  if (swipes.length < 2) {
    return undefined
  }
  return { swipes, swipe_index: swipeIndexOf({ ...message, swipes }) }
}

/** 酒馆会话绑定信息（issue #22）：只导出 id 与就地文本；卡片 / 世界书 / 预设的内容不随归档走。 */
const tavernOf = (tavern: SessionTavern): ArchivedTavern => ({
  cardId: tavern.cardId,
  ...(tavern.cardIds?.length ? { cardIds: [...tavern.cardIds] } : {}),
  ...(tavern.bookIds?.length ? { bookIds: [...tavern.bookIds] } : {}),
  ...(tavern.presetId ? { presetId: tavern.presetId } : {}),
  ...(tavern.authorNote
    ? {
        authorNote: {
          content: tavern.authorNote.content,
          depth: tavern.authorNote.depth,
          enabled: tavern.authorNote.enabled,
        },
      }
    : {}),
  ...(tavern.userName ? { userName: tavern.userName } : {}),
  ...(tavern.persona ? { persona: tavern.persona } : {}),
  ...(tavern.personaId ? { personaId: tavern.personaId } : {}),
  ...(tavern.greetingIndex !== undefined ? { greetingIndex: tavern.greetingIndex } : {}),
  ...(tavern.groupIntro ? { groupIntro: tavern.groupIntro } : {}),
  ...(tavern.templateId ? { templateId: tavern.templateId } : {}),
  ...(tavern.regexIds?.length ? { regexIds: [...tavern.regexIds] } : {}),
  ...(tavern.quickReplies?.length
    ? {
        quickReplies: tavern.quickReplies.map((reply) => ({
          id: reply.id,
          label: reply.label,
          text: reply.text,
        })),
      }
    : {}),
})

export const toSessionFile = (original: Session, exportImage: ExportImage): SessionFile => {
  const session = normalizeSession(original)
  const { ordered, ids } = numberMessages(session.messages)
  const id = (message: Message) => ids.get(message.id) ?? fail('backupInvalidBranches')
  // 提问的开关取首个回答的请求设置。
  const firstReply = new Map<string, AssistantMessage>()
  for (const message of ordered) {
    if (message.role === 'assistant' && message.parentId && !firstReply.has(message.parentId)) {
      firstReply.set(message.parentId, message)
    }
  }
  const messages = ordered.map((message): ChatMessage => {
    const tree = {
      id: id(message),
      parent_id: message.parentId ? (ids.get(message.parentId) ?? null) : null,
    }
    const reply = message.role === 'assistant' ? message : firstReply.get(message.id)
    // issue #22：多候选回复随消息导出；正文片段始终是当前选中的那一条
    const swipes = message.role === 'assistant' ? swipesOf(message) : undefined
    return {
      ...tree,
      role: message.role === 'user' ? 'USER' : 'ASSISTANT',
      status: message.role === 'user' ? 'FINISHED' : replyStatus(message),
      thinking_enabled: reply?.thinking ?? false,
      search_enabled: reply?.search ?? false,
      accumulated_token_usage: message.role === 'user' ? 0 : contextTokens(message),
      inserted_at: iso(message.createdAt),
      fragments:
        message.role === 'user' ? userFragments(message, exportImage) : assistantFragments(message),
      ...(swipes ? { swipes } : {}),
    }
  })
  const current = getVisibleMessages(session).at(-1)
  // 本地扩展（issue #21）：压缩摘要随会话导出；截止消息不在树里（异常数据）时不写该字段。
  const cutoff = session.compression ? ids.get(session.compression.upToMessageId) : undefined
  return {
    id: session.id,
    title: session.title || null,
    // issue #21 跟进：置顶/归档随会话导出，快照恢复后侧栏分组不再丢
    pinned: session.pinned === true,
    ...(session.archived ? { archived: true } : {}),
    // 格式要求非空；空会话没有消息可指向，写 0。
    current_message_id: current ? id(current) : 0,
    inserted_at: iso(session.createdAt),
    updated_at: iso(session.updatedAt),
    messages,
    ...(session.compression && cutoff !== undefined
      ? {
          compression: {
            summary: session.compression.summary,
            up_to_message_id: cutoff,
            rounds: session.compression.rounds,
            ...(session.compression.savedTokens === undefined
              ? {}
              : { saved_tokens: session.compression.savedTokens }),
            ...(session.compression.transcriptTokens === undefined
              ? {}
              : { transcript_tokens: session.compression.transcriptTokens }),
            at: session.compression.at,
          },
        }
      : {}),
    // issue #22：酒馆会话的绑定信息随会话导出；普通会话不写该字段，归档与之前逐字节一致
    ...(session.tavern ? { tavern: tavernOf(session.tavern) } : {}),
  }
}

export const toIndexEntry = (file: SessionFile): SessionIndexEntry => ({
  id: file.id,
  title: file.title,
  pinned: false,
  message_count: file.messages.length,
  inserted_at: file.inserted_at,
  updated_at: file.updated_at,
})
