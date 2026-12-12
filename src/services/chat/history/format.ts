/**
 * 历史会话导出产物（deepseek_data-*.zip）的类型定义。
 *
 * - 时间均为 UTC RFC 3339、Z 结尾，小数秒精度不固定；
 * - 消息树按 id 排序和引用；
 * - 可空字段用 null 表示；可选字段允许缺省。
 */

/** 2026-11-11T02:33:23.270Z */
export type Iso8601Utc = string

export const EXPORT_FORMAT_VERSION = 3

/** manifest.json，ZIP 的第一个条目 */
export type Manifest = { export_format_version: typeof EXPORT_FORMAT_VERSION }

/** chat_session_index.json 的一项，只列出成功写出的会话；位于全部会话 JSON 之后、图片之前 */
export type SessionIndexEntry = {
  id: string
  title: string | null
  pinned: boolean
  message_count: number
  inserted_at: Iso8601Utc
  updated_at: Iso8601Utc
}

/**
 * 本地扩展字段（issue #21）：压缩摘要随会话一起导出，跨设备恢复后长对话仍走摘要。
 * up_to_message_id 指向本文件 messages 的数字 id；官方客户端会忽略未知字段，读取端缺失或非法时按未压缩处理。
 */
export type ArchivedCompression = {
  summary: string
  up_to_message_id: number
  rounds: number
  saved_tokens?: number | null
  transcript_tokens?: number | null
  at: number
}

/** chat_sessions/{session_id}.json */
export type SessionFile = {
  id: string
  title: string | null
  pinned: boolean
  /** 本地扩展（issue #21 跟进）：归档标记；官方导出无此字段，缺省按未归档 */
  archived?: boolean
  /** 用户当前停留的消息，线性化消息树的唯一依据 */
  current_message_id: number
  inserted_at: Iso8601Utc
  updated_at: Iso8601Utc
  /** 消息树，分支靠 parent_id */
  messages: ChatMessage[]
  /** 本地扩展：压缩摘要，可缺省 */
  compression?: ArchivedCompression
  /**
   * 本地扩展（issue #22）：酒馆会话的绑定信息，可缺省。
   * 只保存角色卡 / 世界书 / 预设等的 id 与就地文本，卡片内容本身在酒馆库里、不随归档导出；
   * 缺省或非法时按普通会话导入，不拒绝整个会话。官方导出无此字段。
   */
  tavern?: ArchivedTavern
}

/**
 * 酒馆会话绑定信息的归档形式（issue #22）。字段与酒馆的会话绑定元数据一一对应，
 * 除 cardId 外全部可缺省；官方导出没有这个字段。
 */
export type ArchivedTavern = {
  cardId: string
  cardIds?: string[]
  bookIds?: string[]
  presetId?: string
  authorNote?: { content: string; depth: number; enabled: boolean }
  userName?: string
  persona?: string
  personaId?: string
  greetingIndex?: number
  groupIntro?: string
  templateId?: string
  regexIds?: string[]
  quickReplies?: { id: string; label: string; text: string }[]
}

/** 酒馆多候选回复的归档形式（issue #22）：swipes 是全部候选正文，swipe_index 是当前选中的下标。 */
export type ArchivedSwipes = {
  swipes: string[]
  swipe_index: number
}

export type ChatRole = 'USER' | 'ASSISTANT'

export type ChatMessageStatus =
  | 'WIP'
  | 'FINISHED'
  | 'CONTENT_FILTER'
  | 'FAILED'
  | 'INCOMPLETE'
  | 'CONTEXT_LENGTH_EXCEEDED'
  | 'TIMEOUT'

export type ChatMessage = {
  /** 会话内自增 */
  id: number
  /** null 表示该会话的第一条 */
  parent_id: number | null
  role: ChatRole
  status: ChatMessageStatus
  thinking_enabled: boolean
  search_enabled: boolean
  /** 沿分支累计的上下文 token */
  accumulated_token_usage: number
  inserted_at: Iso8601Utc
  /** 按发生顺序排列 */
  fragments: Fragment[]
  /**
   * 本地扩展（issue #22）：酒馆多候选回复，可缺省。
   * fragments 里的正文始终是 swipe_index 选中的那一条；官方导出无此字段。
   */
  swipes?: ArchivedSwipes
}

/** 用户的提问 */
export type RequestFragment = { type: 'REQUEST'; content: string }

/** 模型的回答，引用标记已剥除 */
export type ResponseFragment = { type: 'RESPONSE'; content: string }

export type ThinkFragment = {
  type: 'THINK'
  content: string
  /** 思考耗时（秒） */
  elapsed_secs: number | null
}

/** 服务端模板（过载、内容过滤、超长等），不能当正常回答放进上下文 */
export type TemplateResponseFragment = { type: 'TEMPLATE_RESPONSE'; content: string }

export type TipStyle = 'INFO' | 'WARNING' | 'CAUTION'

/** 文案使用导出时的兜底语言（en） */
export type TipFragment = { type: 'TIP'; content: string; style: TipStyle }

/** 内容风险提示条，保留原回答内容 */
export type ContentRiskFragment = { type: 'CONTENT_RISK'; content: string; style: TipStyle }

export type PartialFileReadFragment = {
  type: 'PARTIAL_FILE_READ'
  /** 截断后占原文的百分比，0–100 */
  ratio: number
}

export type SearchResult = {
  url: string
  title: string
  snippet: string
  published_at: Iso8601Utc | null
  site_name: string | null
  /** 可选的站点图标。 */
  site_icon?: string | null
}

/** 普通搜索与边想边搜共用的搜索片段，包含可见结果 */
export type ToolSearchFragment = {
  type: 'TOOL_SEARCH'
  queries: string[]
  results: SearchResult[]
  /** 可选的搜索状态；FINISHED 允许空结果 */
  status?: SearchStatus
  /** 可选的模型推理轮次编号 */
  stage_id?: number
  /** 部分产物携带的分组标识，原样保留 */
  group_id?: number
}

export type SearchStatus = 'WIP' | 'FINISHED' | 'FAILED'

export type ToolOpenStatus = 'WIP' | 'FINISHED' | 'FAILED'

/** 边想边搜里打开的页面；页面信息同时为 null 时只有动作、没有内容 */
export type ToolOpenFragment = {
  type: 'TOOL_OPEN'
  status: ToolOpenStatus
  url: string | null
  title: string | null
  snippet?: string | null
  site_name?: string | null
  published_at: Iso8601Utc | null
  stage_id?: number
  group_id?: number
}

export type ToolFindStatus = 'WIP' | 'FINISHED' | 'NO_RESULT' | 'FAILED'

/** 页面内查找，查找词可选 */
export type ToolFindFragment = {
  type: 'TOOL_FIND'
  status: ToolFindStatus
  pattern?: string
  stage_id?: number
  group_id?: number
}

/** 阅读链接结果：可选的 url/title 用于展示；signature 由服务端解密恢复正文 */
export type ReadLinkResult = {
  url?: string
  title?: string | null
  signature: string
}

export type ReadLinkFragment = { type: 'READ_LINK'; results: ReadLinkResult[] }

export type FileEntry = {
  /** 不带 file- 前缀的 UUID */
  id: string
  /** 用户上传时的文件名 */
  file_name: string
  file_size: number
  token_usage: number | null
  inserted_at: Iso8601Utc
  /** 图片导出成功时为 ZIP 条目名，否则为 null；条目也可能不存在 */
  export_path: string | null
  is_image: boolean
  width: number | null
  height: number | null
}

/** 非图片文件只有元数据，本体不在产物里 */
export type FileFragment = { type: 'FILE'; files: FileEntry[] }

export type ImageSearchStatus = SearchStatus

export type ImageSearchResult = {
  title: string
  source_page_url: string
  snippet: string
  site_name: string | null
  published_at: Iso8601Utc | null
}

/** 图搜结果元数据，支持可选的 image_indexes */
export type ToolImageSearchFragment = {
  type: 'TOOL_IMAGE_SEARCH'
  status: ImageSearchStatus
  image_indexes?: number[]
  results: ImageSearchResult[]
  stage_id?: number
  group_id?: number
}

export type Fragment =
  | RequestFragment
  | ResponseFragment
  | ThinkFragment
  | TemplateResponseFragment
  | TipFragment
  | ContentRiskFragment
  | PartialFileReadFragment
  | ToolSearchFragment
  | ToolOpenFragment
  | ToolFindFragment
  | ReadLinkFragment
  | FileFragment
  | ToolImageSearchFragment
