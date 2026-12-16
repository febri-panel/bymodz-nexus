/**
 * 酒馆（SillyTavern）纯前端移植的共享类型契约（2.7.45）。
 *
 * 概念与数据格式对齐 SillyTavern（AGPL-3.0，https://github.com/SillyTavern/SillyTavern）：
 * 角色卡（chara spec v1/v2/v3）、世界书（lorebook / character_book）、
 * 宏（{{char}} 等指令）、ST 聊天 JSONL。本文件是各模块的接口契约，
 * 任何模块不得反向 import chat store（依赖方向：tavern/* 只依赖纯逻辑）。
 */

/** 角色卡（本项目规范化后的形态，字段对齐 chara spec v3） */
export type TavernCard = {
  id: string
  /** 卡规范来源：v1 旧版、v2 chara 块、v3 ccv3 块、json 纯 JSON 导入 */
  spec: 'v1' | 'v2' | 'v3' | 'json'
  name: string
  description: string
  personality: string
  scenario: string
  /** 开场白（第一条 assistant 消息文本，含宏） */
  firstMes: string
  /** v3 附加开场白；不含 firstMes */
  alternateGreetings: string[]
  /** v3 开场白切换（0 = firstMes，n≥1 = alternateGreetings[n-1]） */
  greetingIndex?: number
  mesExample: string
  /** 系统提示覆盖；'' 表示用默认组装模板 */
  systemPrompt: string
  creatorNotes: string
  tags: string[]
  /** 头像 data URL（空串时界面显示名字首字） */
  avatar: string
  /** 卡内嵌世界书 id（导入 PNG character_book 时生成；可为空） */
  bookId?: string
  /**
   * 卡状态条（2.7.47 移植 ST status_block）：由助手回复里的 `<status>…</status>` 抽取写入，
   * 下一轮作为 {{status}} 宏与卡状态注记回灌 system。旧数据缺省 = 无状态。
   */
  status?: string
  createdAt: number
  updatedAt: number
}

/** 世界书条目（对齐 ST WorldInfoEntry 的实用子集） */
export type LoreEntry = {
  id: string
  /** 主关键词；空数组 = 常量条目（constant） */
  keys: string[]
  /** 副关键词（selective 时要求命中之一） */
  secondaryKeys: string[]
  /** 备注名（界面展示） */
  comment: string
  content: string
  /** 常量注入：无视关键词，每轮按 order 注入 */
  constant: boolean
  /** 选择性：主键命中且副键命中才激活 */
  selective: boolean
  caseSensitive: boolean
  /** 词边界匹配（默认 true，与 ST 一致） */
  wholeWord: boolean
  /** 关键词按正则解释（非法正则退回字面量） */
  useRegex: boolean
  /** 优先级：数字大者先入预算 */
  order: number
  /** 激活后注入深度：0/1 = 最新消息附近；>1 = 往回数 N 条 */
  depth: number
  /** 注入位置：defs = 并入系统提示；depth = 作为独立 system 消息按深度插入 */
  position: 'defs' | 'depth'
  enabled: boolean
  /**
   * 触发模拟扩展（2.7.46 移植自 rolecard-editor，MIT © axxdllw）：
   * 以下字段全部可选，缺省行为与旧版逐字节一致。
   */
  /** 激活概率 0–100（缺省 100）；关键词命中后按概率掷骰 */
  probability?: number
  /** 包含组名（同组互斥按权重竞争，组内 groupWeight 0–100 缺省 100） */
  group?: string
  groupWeight?: number
  /** 粘性：命中后额外保持 N 轮持续激活（0 = 关） */
  sticky?: number
  /** 冷却：激活后休眠 N 轮 */
  cooldown?: number
  /** 延迟：命中后等 N 轮才首次注入 */
  delay?: number
}

export type LoreBook = {
  id: string
  name: string
  entries: LoreEntry[]
  /** 递归激活：已激活条目的正文再参与关键词扫描（有迭代上限） */
  recursive: boolean
  /** 扫描最近几条消息文本（含本轮提问）；1–10，默认 2 */
  scanDepth: number
  /** 注入预算（估算 token）；超出按 order 截断 */
  budgetTokens: number
}

/** 采样预设：映射到本项目请求体的标准字段 */
export type TavernPreset = {
  id: string
  name: string
  /** 0–2；-1 表示沿用全局设置 */
  temperature: number
  /** 0–1；-1 = 沿用全局 */
  topP: number
  /** -2~2；0 = 不覆盖 */
  frequencyPenalty: number
  presencePenalty: number
}

/** 作者注（Author's Note）：固定深度的 system 插入 */
export type AuthorNote = {
  content: string
  depth: number
  enabled: boolean
}

/** 会话绑定元数据（Session.tavern 字段；缺失 = 普通会话，行为零变化） */
export type SessionTavern = {
  cardId: string
  /**
   * 多卡群聊（2.7.45 深度移植）：存在且多于一个时，各卡按顺序组成群像，
   * 替代单卡人格；cardId 始终同步为组内第一位，兼容旧链路。
   */
  cardIds?: string[]
  /** 附加世界书（除卡自带 bookId 之外用户勾选的） */
  bookIds?: string[]
  presetId?: string
  authorNote?: AuthorNote
  /** {{user}} 宏与 ST 一致的用户名；空 = 用全局 profile */
  userName?: string
  /** {{persona}} 注入文本（就地覆盖；空则回退 personaId 或全局 persona） */
  persona?: string
  /** 引用存储的 persona（personas 集合）；persona 就地文本优先 */
  personaId?: string
  /** 会话内切换开场白（覆盖卡默认 greetingIndex） */
  greetingIndex?: number
  /**
   * 群聊介绍（2.7.49 移植 ST group.intro）：多卡群聊会话的「群聊背景」文本，
   * 组装时渲染宏后注入在主提示之后、角色卡组之前。仅群聊（>1 卡）生效，长度钳到 GROUP_INTRO。
   */
  groupIntro?: string
  /** 上下文模板 id；空 = 用全局默认模板 */
  templateId?: string
  /** 会话级正则脚本 id（叠加在全局脚本之上） */
  regexIds?: string[]
  /** 快捷回复按钮（输入栏上方；点击即按宏渲染后作为用户消息发送） */
  quickReplies?: QuickReply[]
}

/** 宏渲染上下文；所有字段已由调用方裁剪/兜底 */
export type MacroContext = {
  charName: string
  userName: string
  persona?: string
  scenario?: string
  /** 最近一条消息文本（{{lastmessage}}），截断后传入 */
  lastMessage?: string
  /** 卡描述（{{desc}}）；群聊为「## 卡名」分块拼接 */
  desc?: string
  /** 卡性格（{{personality}}）；群聊同上 */
  personality?: string
  /** 角色性别（{{identity}} 的性别段）；卡规范没有该字段时为空串 */
  gender?: string
  /** 身份短语（{{identity}}）；缺省时由 gender + personality/name 组装 */
  identity?: string
  /** 卡状态条（{{status}}）；由上一轮回复的 status 块抽取，缺省空串 */
  status?: string
}

/**
 * 上下文模板部件 id（对齐 SillyTavern 的 Prompt Manager / Context Template）。
 * 每个部件在系统提示里按 order 排列、可单独开关，main/jailbreak/authorNote 支持自定义文本覆盖。
 */
export type ContextPartId =
  | 'main'
  | 'worldBefore'
  | 'charDescription'
  | 'charPersonality'
  | 'scenario'
  | 'persona'
  | 'worldAfter'
  | 'exampleMessages'
  | 'authorNote'
  | 'jailbreak'

export type ContextPart = {
  id: ContextPartId
  enabled: boolean
  /** 排序：小者在前 */
  order: number
  /** 自定义文本覆盖（仅 main / jailbreak / authorNote 生效；空 = 用默认） */
  custom?: string
}

export type ContextTemplate = {
  id: string
  name: string
  parts: ContextPart[]
}

/**
 * 正则脚本（对齐 SillyTavern Regex/Find-Replace）：对出站提示或入站回复做替换。
 * scope 决定作用对象，placement 决定改的是「发给模型的文本」还是「仅界面显示」，
 * min/maxDepth 限定命中历史消息的深度（0 = 最新一条，-1 = 不限）。
 */
export type RegexScript = {
  id: string
  name: string
  enabled: boolean
  /** 正则源（不含分隔符）；非法正则整条跳过 */
  pattern: string
  /** 标志子集 gimsuy */
  flags: string
  /** 替换模板：支持 $1..$9、$&，以及宏 {{user}} 等（渲染后替换） */
  substitute: string
  /** 作用对象：prompt = 用户消息，response = 助手回复，both = 两者 */
  scope: 'prompt' | 'response' | 'both'
  /** promptSend = 改写发给模型的文本；display = 仅改写界面显示（不改历史/请求） */
  placement: 'promptSend' | 'display'
  /** 深度下限（0 = 最新消息）；-1 = 不限 */
  minDepth: number
  /** 深度上限；-1 = 不限 */
  maxDepth: number
  /** 是否要求整条消息完全匹配（true）还是子串替换（false） */
  matchWholeMessage: boolean
}

/** 用户人设（对齐 SillyTavern Personas，可存多套并切换） */
export type Persona = {
  id: string
  name: string
  /** {{persona}} 注入正文 */
  description: string
  /** 头像 data URL（空串显示名字首字） */
  avatar: string
}

/** 快捷回复按钮 */
export type QuickReply = {
  id: string
  label: string
  /** 点击后作为用户消息发送的文本（含宏，发送前渲染） */
  text: string
}

/** 世界书命中结果（prompt 组装用） */
export type LoreHit = {
  entryId: string
  bookName: string
  /** 命中的关键词（常量条目为 ''） */
  key: string
  content: string
  position: 'defs' | 'depth'
  depth: number
  order: number
}

/** 卡字段合并组装出的提示词模板标记（prompt.ts 内实现，此处仅约定常量） */
export const TAVERN_TEMPLATE_MARKERS = [
  '{{description}}',
  '{{personality}}',
  '{{scenario}}',
  '{{mesExamples}}',
  '{{worldBefore}}',
  '{{char}}',
  '{{user}}',
] as const

/** 上下文模板部件的默认顺序与开关（对齐 ST 默认 context template 的精神） */
export const DEFAULT_CONTEXT_PARTS: ContextPart[] = [
  { id: 'main', enabled: true, order: 0 },
  { id: 'worldBefore', enabled: true, order: 10 },
  { id: 'charDescription', enabled: true, order: 20 },
  { id: 'charPersonality', enabled: true, order: 30 },
  { id: 'scenario', enabled: true, order: 40 },
  { id: 'persona', enabled: true, order: 50 },
  { id: 'worldAfter', enabled: true, order: 60 },
  { id: 'exampleMessages', enabled: true, order: 70 },
  { id: 'authorNote', enabled: true, order: 80 },
  { id: 'jailbreak', enabled: false, order: 90 },
]

/** 各存储条数/长度上限（导入与编辑统一裁剪，防 localStorage/IDB 炸库） */
export const TAVERN_LIMITS = {
  CARDS: 300,
  BOOKS: 60,
  ENTRIES_PER_BOOK: 512,
  PRESETS: 40,
  TEMPLATES: 40,
  REGEX_SCRIPTS: 60,
  PERSONAS: 40,
  QUICK_REPLIES: 24,
  NAME: 200,
  FIELD: 30000,
  ENTRY_CONTENT: 8000,
  GREETINGS: 8,
  TAGS: 20,
  TAG: 60,
  KEYS_PER_ENTRY: 20,
  KEY: 120,
  BOOK_NAME: 120,
  USER_NAME: 60,
  PERSONA: 8000,
  AUTH_NOTE: 4000,
  DEPTH_MAX: 20,
  REGEX_PATTERN: 2000,
  REGEX_SUBSTITUTE: 4000,
  REGEX_FLAGS: 'gimsuy',
  QUICK_LABEL: 60,
  QUICK_TEXT: 4000,
  TEMPLATE_NAME: 60,
  /** 群聊介绍（ST group.intro）正文长度上限（字符） */
  GROUP_INTRO: 2000,
  /** 群聊单会话最多几张卡（对齐既有角色群聊规模） */
  GROUP_CARDS: 6,
  /** 单会话最多附加几本世界书（不含卡自带；对齐 ST 同时激活多本的现实规模） */
  SESSION_BOOKS: 20,
} as const
