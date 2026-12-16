/**
 * 酒馆回合规划（2.7.45，SillyTavern 深度移植）：把会话的 tavern 元数据解析成
 * 「本轮实际要发的系统提示 + 深度注记 + 采样覆盖 + 上下文预算」，供 chat/store 的 streamReply 消费。
 *
 * 组装管线（对齐 SillyTavern Prompt Manager）：
 * 解析角色（单卡 / 多卡群聊）→ 收集世界书并按扫描深度激活 → defs 命中与卡字段灌进
 * 上下文模板（有序部件，可开关/覆盖）→ 整段一次性宏渲染 → at-depth 命中与作者注按深度注记。
 * 官方与非 chat-completions 协议把注记降级拼到本轮提问尾部（保护前缀缓存）。
 */
import { estimateTokens } from './sessionStats.js'
import { contextWindowFor } from './contextUsage.js'
import { assembleContext, defaultContextTemplate, NARRATOR_MAIN_PROMPT } from '../tavern/contextTemplate.js'
import type { ContextPartContent } from '../tavern/contextTemplate.js'
import { renderMacro } from '../tavern/macro.js'
import { formatStatusBlock } from '../tavern/tavernStatus.js'
import { assembleLore, formatLoreBlock, matchLore } from '../tavern/worldbook.js'
import {
  TAVERN_LIMITS,
  type ContextTemplate,
  type LoreHit,
  type SessionTavern,
  type TavernCard,
} from '../tavern/types.js'
import { clampGroupIntro, useTavern } from '../tavern/tavernStore.js'

/**
 * 全局酒馆设置（来自 settings.ts）经依赖注入提供，避免 tavernTurn 反向 import settings
 * 把 defaultCot 等 assets/*.txt 拖进 node 单测（与 sessionStats/pricingRules 同款处理）。
 */
export type TavernGlobalSettings = {
  tavernScanDepth: number
  tavernBudgetPercent: boolean
  tavernRecursiveScan: boolean
  tavernContextPercent: number
  tavernDefaultPresetId: string
  tavernDefaultTemplateId: string
}

const DEFAULT_TAVERN_SETTINGS: TavernGlobalSettings = {
  tavernScanDepth: 2,
  tavernBudgetPercent: false,
  tavernRecursiveScan: false,
  tavernContextPercent: 80,
  tavernDefaultPresetId: '',
  tavernDefaultTemplateId: '',
}

let tavernSettingsProvider: () => TavernGlobalSettings = () => DEFAULT_TAVERN_SETTINGS

/** 由 store.ts 在模块作用域绑定到 useSettings；未绑定时用默认值（node 单测场景） */
export const bindTavernSettings = (provider: () => TavernGlobalSettings): void => {
  tavernSettingsProvider = provider
}

const tavernSettings = (): TavernGlobalSettings => tavernSettingsProvider()

/**
 * 「设置 → 角色」耦合（2.7.47 需求3）：酒馆会话可以把 personaId 指向聊天角色库，
 * 取值形如 `role:<companionRoleId>`，把该角色的 prompt 当作 {{user}} 侧人设注入，
 * 并把角色名用作 {{user}} 的回落称呼（「我用这个角色的身份和卡对话」语义）。
 *
 * 依赖方向与 bindTavernSettings 同款：companion.ts 在模块作用域用 localStorage 建 zustand store，
 * 直接 import 会把这份副作用与 settings 侧依赖拖进 tavernTurn 的单测链路，
 * 所以这里只声明最小结构，由 store.ts 在模块作用域绑定 provider；未绑定（纯 node 单测、
 * 或角色已删除）时静默回落酒馆人设库 / 全局 persona，不让整轮组装炸掉。
 */
export const ROLE_PERSONA_SCHEME = 'role:'

/** tavernTurn 只需要这四个字段；companion.Role 是它的超集 */
export type RolePersona = { id: string; name: string; gender?: string; prompt: string }

/** {{user}} 人设前缀行：宏在整段组装后统一渲染，这里保留字面量 {{user}} */
const ROLE_PERSONA_PREFIX = '{{user}} 的人设：'

let rolePersonaProvider: ((roleId: string) => RolePersona | null) | null = null

/** 由 store.ts 绑定到 companion 的 getRole；传 null 可解绑（测试用） */
export const bindRolePersona = (
  provider: ((roleId: string) => RolePersona | null) | null
): void => {
  rolePersonaProvider = provider
}

/** 拼一个「设置角色」的 personaId */
export const rolePersonaId = (roleId: string): string => `${ROLE_PERSONA_SCHEME}${roleId}`

/** personaId 是否指向设置角色库 */
export const isRolePersonaId = (personaId?: string): boolean =>
  typeof personaId === 'string' && personaId.startsWith(ROLE_PERSONA_SCHEME)

/** 命中的设置角色 → { 人设文本, 角色名 }；未命中 / 无 prompt / 未绑定 provider 返回 null */
const matchRolePersona = (personaId?: string): { text: string; name: string } | null => {
  if (!isRolePersonaId(personaId) || !rolePersonaProvider) {
    return null
  }
  const role = rolePersonaProvider((personaId ?? '').slice(ROLE_PERSONA_SCHEME.length))
  const prompt = (role?.prompt ?? '').trim()
  if (!role || prompt === '') {
    return null
  }
  return { text: `${ROLE_PERSONA_PREFIX}\n${prompt}`, name: (role.name ?? '').trim() }
}

/** 取设置角色的人设注入文本；未命中返回 null */
export const rolePersonaText = (personaId?: string): string | null =>
  matchRolePersona(personaId)?.text ?? null

export type TavernNote = { content: string; depth: number }

export type TavernSampling = {
  temperature?: number
  topP?: number
  frequencyPenalty?: number
  presencePenalty?: number
}

export type TavernTurnPlan = {
  system: string
  /** 群聊时为「A、B」联合名，单卡为卡名；用于 {{char}} 宏与标题 */
  charName: string
  /** 群聊各卡名（用于会话横幅展示） */
  charNames: string[]
  /** 按深度插入的 system 注记（chat-completions 可用） */
  notes: TavernNote[]
  /** 不支持中途 system 时的退化文本（拼到提问尾部） */
  notesFallback: string
  sampling: TavernSampling
}

/** 历史消息的最小投影，避免依赖 chat 类型造成循环 */
export type TavernHistoryItem = { role: string; content: string }

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** 取会话生效的角色卡列表：cardIds（群聊）优先，否则单卡；过滤不存在的 id，上限 GROUP_CARDS */
const resolveCards = (meta: SessionTavern): TavernCard[] => {
  const state = useTavern.getState()
  const ids = meta.cardIds?.length ? meta.cardIds : [meta.cardId]
  const cards: TavernCard[] = []
  for (const id of ids) {
    const card = state.cards.find((item) => item.id === id)
    if (card) {
      cards.push(card)
    }
    if (cards.length >= TAVERN_LIMITS.GROUP_CARDS) {
      break
    }
  }
  return cards
}

/** 人设解析结果：text = {{persona}} 注入正文；roleName = 设置角色名（作 {{user}} 回落） */
export type PersonaResolution = { text: string; roleName: string }

/**
 * 解析生效 persona：会话就地文本 > 设置角色（`role:<id>`）> 会话引用的酒馆人设 > 全局 persona。
 * 任一环节拿不到有效文本都继续往下回落，绝不抛错。
 */
export const resolvePersonaRef = (meta: SessionTavern): PersonaResolution => {
  const state = useTavern.getState()
  const inline = (meta.persona ?? '').trim()
  if (inline !== '') {
    return { text: inline, roleName: '' }
  }
  if (meta.personaId) {
    const rolePersona = isRolePersonaId(meta.personaId) ? matchRolePersona(meta.personaId) : null
    if (rolePersona) {
      return { text: rolePersona.text, roleName: rolePersona.name }
    }
    const persona = state.personas.find((item) => item.id === meta.personaId)
    if (persona && persona.description.trim() !== '') {
      return { text: persona.description, roleName: '' }
    }
  }
  return { text: state.persona, roleName: '' }
}

/** 解析生效 persona 的注入文本（只要正文，不要角色名） */
export const resolvePersona = (meta: SessionTavern): string => resolvePersonaRef(meta).text

/** 解析生效上下文模板：会话指定 > 全局默认 > 内置默认 */
const resolveTemplate = (meta: SessionTavern): ContextTemplate => {
  const state = useTavern.getState()
  const settings = tavernSettings()
  const id = meta.templateId || settings.tavernDefaultTemplateId
  if (id) {
    const found = state.templates.find((item) => item.id === id)
    if (found) {
      return found
    }
  }
  return defaultContextTemplate()
}

/** 多卡群聊：把各卡同一字段拼成带名字的独立块（对齐既有角色群聊的分块注入） */
const groupField = (cards: TavernCard[], pick: (card: TavernCard) => string): string => {
  // 无卡纯世界书会话（2.7.67 反馈3）：字段全空。旧兜底对象只带 description，
  // scenario / personality 等 pick 会摸到 undefined——空数组必须先短路
  if (cards.length === 0) {
    return ''
  }
  if (cards.length === 1) {
    return pick(cards[0]).trim()
  }
  return cards
    .map((card) => {
      const text = pick(card).trim()
      return text === '' ? '' : `## ${card.name}\n${text}`
    })
    .filter((block) => block !== '')
    .join('\n\n')
}

/**
 * {{identity}} 组装：单卡取「性格」，性格为空回落脚本名；
 * 群聊按「卡名：性格」串联。卡规范没有 gender 字段，需要时由 MacroContext.gender 提供。
 */
const identityField = (cards: TavernCard[]): string => {
  if (cards.length <= 1) {
    const card = cards[0]
    if (!card) {
      return ''
    }
    return card.personality.trim() !== '' ? card.personality.trim() : card.name.trim()
  }
  return cards
    .map(
      (card) =>
        `${card.name}：${card.personality.trim() !== '' ? card.personality.trim() : card.name}`
    )
    .filter((part) => part !== '')
    .join('；')
}

/** 世界书预算：percent 模式按上下文窗口百分比换算，否则用书的固定 token */
const resolveBudget = (bookBudget: number, contextWindow: number, percent: boolean): number =>
  percent ? Math.round(contextWindow * (clamp(bookBudget, 1, 100) / 100)) : bookBudget

export const startTavernChatSeed = (cardId: string, greetingIndex?: number) => {
  const state = useTavern.getState()
  const card = state.cards.find((item) => item.id === cardId)
  if (!card) {
    return null
  }
  const userName = state.userName.trim() || 'User'
  const raw = [card.firstMes, ...card.alternateGreetings][
    Math.min(Math.max(greetingIndex ?? card.greetingIndex ?? 0, 0), card.alternateGreetings.length)
  ]
  const text = renderMacro(raw ?? '', {
    charName: card.name,
    userName,
    persona: state.persona,
    scenario: card.scenario,
    desc: card.description,
    personality: card.personality,
    identity: identityField([card]),
    status: card.status ?? '',
  }).trim()
  return {
    cardId: card.id,
    charName: card.name,
    avatar: card.avatar,
    greeting: text,
    userName,
  }
}

/**
 * 多卡群聊开场：用第一位卡的开场白（宏里的 {{char}} 落定为联合名）。
 * 返回 cardIds 供 store 建会话；无有效卡返回 null。
 */
export const startTavernGroupSeed = (cardIds: string[], greetingIndex?: number) => {
  const state = useTavern.getState()
  const cards = cardIds
    .map((id) => state.cards.find((item) => item.id === id))
    .filter((card): card is TavernCard => card !== undefined)
    .slice(0, TAVERN_LIMITS.GROUP_CARDS)
  if (cards.length < 2) {
    return null
  }
  const first = cards[0]
  const userName = state.userName.trim() || 'User'
  const joinedName = cards.map((card) => card.name).join('、')
  const raw = [first.firstMes, ...first.alternateGreetings][
    Math.min(
      Math.max(greetingIndex ?? first.greetingIndex ?? 0, 0),
      first.alternateGreetings.length
    )
  ]
  const greeting = renderMacro(raw ?? '', {
    charName: joinedName,
    userName,
    persona: state.persona,
    scenario: first.scenario,
  }).trim()
  return {
    cardIds: cards.map((card) => card.id),
    charName: joinedName,
    charNames: cards.map((card) => card.name),
    greeting,
    userName,
  }
}

/**
 * 世界书独白开场（2.7.67 反馈3）：无卡、无开场白，会话挂空 cardId + 单本世界书，
 * planTavernTurn 据此走 NARRATOR 模式（{{char}}=书名，书中常量条目恒注入）。
 * 无有效书返回 null。
 */
export const startBookChatSeed = (bookId: string) => {
  const state = useTavern.getState()
  const book = state.books.find((item) => item.id === bookId)
  if (!book) {
    return null
  }
  return {
    bookId: book.id,
    bookName: book.name.trim() || '未命名世界书',
    userName: state.userName.trim() || 'User',
  }
}

export const planTavernTurn = (
  meta: SessionTavern,
  questionText: string,
  history: TavernHistoryItem[],
  fallbackUserName: string,
  model: string
): TavernTurnPlan | null => {
  const settings = tavernSettings()
  const cards = resolveCards(meta)
  const state = useTavern.getState()

  // 世界书：各卡自带 bookId + 会话附加 bookIds，去重
  const bookIds: string[] = []
  for (const card of cards) {
    if (card.bookId && !bookIds.includes(card.bookId)) {
      bookIds.push(card.bookId)
    }
  }
  for (const id of meta.bookIds ?? []) {
    if (typeof id === 'string' && id !== '' && !bookIds.includes(id)) {
      bookIds.push(id)
    }
  }
  const books = bookIds
    .map((id) => state.books.find((book) => book.id === id))
    .filter((book): book is NonNullable<typeof book> => book !== undefined)

  // 2.7.67 反馈3：无角色卡也允许开——只要会话挂了至少一本世界书（世界书独白 / 互动过剧情）。
  // 既无卡又无有效书才回 null；此时 main 段换 NARRATOR 指令、{{char}} 落定为书名。
  if (cards.length === 0 && books.length === 0) {
    return null
  }
  const isGroup = cards.length > 1

  const personaRef = resolvePersonaRef(meta)
  const userName =
    meta.userName?.trim() ||
    // 绑定「设置角色」当人设时，角色名即 {{user}} 称呼（会话内显式改名优先级更高）
    personaRef.roleName ||
    state.userName.trim() ||
    fallbackUserName ||
    'User'
  const persona = personaRef.text
  // 无卡纯世界书会话：{{char}} 落定为第一本世界书名（NARRATOR 指令里的世界名）
  const charName = isGroup
    ? cards.map((card) => card.name).join('、')
    : cards.length > 0
      ? cards[0].name
      : (books[0]?.name?.trim() || '世界')
  const lastMessage = history.length
    ? history[history.length - 1].content
    : questionText.slice(0, 2000)
  // 卡状态条（上一轮 <status> 抽取结果）：既喂 {{status}} 宏，也单独注进 system
  const cardStatus = groupField(cards, (card) => card.status ?? '')

  // 扫描文本：最近若干条历史 + 本轮提问；扫描深度取「全局下限」与「书内值」的较大者
  const contextWindow = contextWindowFor(model)
  const scanDepth = books.length
    ? Math.max(...books.map((book) => Math.max(book.scanDepth, settings.tavernScanDepth)))
    : settings.tavernScanDepth
  const scanText = [
    ...history.slice(-(scanDepth * 2 - 1)).map((item) => item.content),
    questionText,
  ].join('\n')

  const macroCtx = {
    charName,
    userName,
    persona,
    scenario: groupField(cards, (card) => card.scenario),
    lastMessage: lastMessage.slice(0, 2000),
    // 2.7.47 宏包补全：卡描述 / 性格 / 身份 / 状态条
    desc: groupField(cards, (card) => card.description),
    personality: groupField(cards, (card) => card.personality),
    identity: identityField(cards),
    status: cardStatus,
  }

  // 世界书激活：逐书扫描 → 预算截断 → defs / depth 分流
  const defsHits: LoreHit[] = []
  const depthHits: LoreHit[] = []
  for (const book of books) {
    const recursive = book.recursive || settings.tavernRecursiveScan
    const scanBook = recursive && !book.recursive ? { ...book, recursive: true } : book
    const hits = matchLore([scanBook], scanText, { estimate: estimateTokens })
    if (!hits.length) {
      continue
    }
    const budget = resolveBudget(book.budgetTokens, contextWindow, settings.tavernBudgetPercent)
    const split = assembleLore(hits, budget, estimateTokens)
    defsHits.push(...split.defs)
    depthHits.push(...split.depth)
  }

  // 上下文模板组装（未渲染宏）：把卡字段、lore、persona、示例灌进有序部件
  const mainOverride = cards.map((card) => card.systemPrompt.trim()).find((text) => text !== '')
  const authorNote = meta.authorNote
  const authorNoteText =
    authorNote && authorNote.enabled && authorNote.content.trim() !== ''
      ? authorNote.content.trim()
      : ''
  // 深度 0 的作者注并入系统（作为模板 authorNote 部件）；深度 >0 走注记
  const authorInSystem =
    authorNoteText !== '' && (authorNote?.depth ?? 0) <= 0 ? authorNoteText : ''
  // 群聊介绍（2.7.49 需求2，移植 ST group.intro）：仅多卡群聊注入，长度先钳到 GROUP_INTRO。
  // 作为 charDescription 部件的前置段——默认上下文模板里它排在 main（群指令）之后、
  // 各卡描述块之前，正是 ST 群聊上下文里 group.intro 的位置；
  // 文本随整段组装统一过一次 renderMacro，所以 {{char}} / {{user}} 等宏照常生效。
  const groupIntroText = isGroup ? clampGroupIntro(meta.groupIntro) : ''
  const groupIntroBlock = groupIntroText === '' ? '' : `## 群聊背景\n${groupIntroText}`
  const cardDescriptions = groupField(cards, (card) => card.description)
  const content: ContextPartContent = {
    // 卡自带 systemPrompt 优先；无卡纯世界书会话注入叙述者主段（2.7.67 反馈3）
    main: mainOverride || (cards.length === 0 ? NARRATOR_MAIN_PROMPT : ''),
    worldBefore: formatLoreBlock(defsHits),
    worldAfter: '',
    charDescription:
      groupIntroBlock === '' ? cardDescriptions : `${groupIntroBlock}\n\n${cardDescriptions}`,
    charPersonality: groupField(cards, (card) => card.personality),
    scenario: groupField(cards, (card) => card.scenario),
    persona,
    exampleMessages: groupField(cards, (card) => card.mesExample),
    authorNote: authorInSystem,
  }
  const template = resolveTemplate(meta)
  const assembled = renderMacro(assembleContext(template, content), macroCtx)
  // 卡状态条注进 system：让模型看见上一轮落下的状态；正文里已含同一段（模板显式用了 {{status}}）时不重复注入
  const statusNote = cardStatus === '' ? '' : renderMacro(formatStatusBlock(cardStatus), macroCtx)
  const system =
    statusNote === '' || assembled.includes(cardStatus)
      ? assembled
      : `${assembled}\n\n${statusNote}`

  // 深度注记：at-depth lore 命中 + 深度 >0 的作者注
  const notes: TavernNote[] = depthHits.slice(0, 8).map((hit) => ({
    content: renderMacro(hit.content, macroCtx),
    depth: clamp(hit.depth, 1, TAVERN_LIMITS.DEPTH_MAX),
  }))
  if (authorNoteText !== '' && authorInSystem === '') {
    notes.push({
      content: renderMacro(authorNoteText, macroCtx),
      depth: clamp(Math.round(authorNote?.depth ?? 1), 1, TAVERN_LIMITS.DEPTH_MAX),
    })
  }

  // 采样预设：会话指定 > 全局默认
  const presetId = meta.presetId || settings.tavernDefaultPresetId
  const preset = presetId ? state.presets.find((item) => item.id === presetId) : undefined
  const sampling: TavernSampling = {}
  if (preset) {
    if (preset.temperature >= 0) {
      sampling.temperature = preset.temperature
    }
    if (preset.topP >= 0) {
      sampling.topP = preset.topP
    }
    if (preset.frequencyPenalty !== 0) {
      sampling.frequencyPenalty = preset.frequencyPenalty
    }
    if (preset.presencePenalty !== 0) {
      sampling.presencePenalty = preset.presencePenalty
    }
  }

  return {
    system,
    charName,
    charNames: cards.map((card) => card.name),
    notes,
    notesFallback: notes.map((item) => item.content).join('\n\n'),
    sampling,
  }
}

/** 把注记列表按深度落到请求消息数组（返回新数组，不改入参） */
export const applyTavernNotes = <T extends { role: string }>(
  messages: T[],
  plan: TavernTurnPlan,
  make: (content: string) => T
): T[] => {
  let next = messages
  for (const note of plan.notes) {
    next = injectNote(next, note, make)
  }
  return next
}

/** 单条注记按深度倒数插入（depth=1 → 最后一条之前）；越界钳到队首之后 */
const injectNote = <T extends { role: string }>(
  messages: T[],
  note: TavernNote,
  make: (content: string) => T
): T[] => {
  if (note.content.trim() === '') {
    return messages
  }
  const list = [...messages]
  const depth = clamp(Math.round(note.depth) || 1, 1, TAVERN_LIMITS.DEPTH_MAX)
  const index = list.length === 0 ? 0 : clamp(list.length - depth, 1, list.length)
  list.splice(index, 0, make(note.content))
  return list
}

/**
 * 上下文窗口预算（估算 token）：contextWindow × tavernContextPercent%。
 * 酒馆会话组装后超过该预算时，从最旧的历史消息开始截断。
 * 2.7.47：上限为 0 时返回 0 —— 完全关闭自动截断，滑窗不再移动请求前缀，
 * DeepSeek 服务端前缀缓存得以逐轮命中（issue #14 建议）。
 */
export const computeTavernContextBudget = (model: string): number => {
  const percent = tavernSettings().tavernContextPercent
  if (percent <= 0) {
    return 0
  }
  return Math.round(contextWindowFor(model) * (clamp(percent, 10, 100) / 100))
}

/**
 * 按预算截断请求消息：保留首条 system 与最后一条 user，从最旧的历史消息整条丢弃，
 * 直到估算 token 落进预算。返回新数组；不改动入参。预算非法或已达标时原样返回。
 */
export const truncateTavernMessages = <T extends { role: string; content: unknown }>(
  messages: T[],
  budgetTokens: number,
  estimate: (text: string) => number = estimateTokens
): T[] => {
  if (!Number.isFinite(budgetTokens) || budgetTokens <= 0 || messages.length <= 2) {
    return messages
  }
  const sizeOf = (message: T): number =>
    estimate(
      typeof message.content === 'string' ? message.content : JSON.stringify(message.content)
    )
  let total = messages.reduce((sum, message) => sum + sizeOf(message), 0)
  if (total <= budgetTokens) {
    return messages
  }
  const next = [...messages]
  // 从索引 1 起丢弃（保留 0 号 system），且始终保留最后一条
  let cursor = next.length > 0 && next[0].role === 'system' ? 1 : 0
  while (total > budgetTokens && cursor < next.length - 1) {
    total -= sizeOf(next[cursor])
    next.splice(cursor, 1)
  }
  return next
}
