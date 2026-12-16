/**
 * 上下文模板（SillyTavern Prompt Manager / Context Template）有序组装引擎（酒馆模式移植，纯前端）。
 *
 * 概念对齐 SillyTavern（AGPL-3.0，https://github.com/SillyTavern/SillyTavern）：
 * 系统提示由部件组成——main / 世界书前后注入 / 角色描述 / 性格 / 场景 / 用户人设 /
 * 示例对话 / 作者注 / jailbreak——按 order 升序排列、可单独开关，
 * main / jailbreak / authorNote 支持 custom 文本覆盖。
 *
 * 纯函数模块：只依赖 ./types.js 的类型与默认部件表、./prompt.js 的空行归一，无 DOM。
 * 本模块**不做宏渲染**：content 里的 {{char}}/{{user}} 等标记原样保留，
 * 由调用方在组装结果上统一渲染一次（macro.ts 的 renderMacro）。
 */

import { collapseBlankLines } from './prompt.js'
import { DEFAULT_CONTEXT_PARTS, TAVERN_LIMITS } from './types.js'
import type { ContextPart, ContextPartId, ContextTemplate } from './types.js'

/** 各部件已渲染/待渲染的原始文本；缺省或空串表示该部件无内容（组装时整段跳过）。 */
export type ContextPartContent = {
  main?: string
  worldBefore?: string
  charDescription?: string
  charPersonality?: string
  scenario?: string
  persona?: string
  worldAfter?: string
  exampleMessages?: string
  authorNote?: string
  jailbreak?: string
}

/** assembleContext 的可选项 */
export type AssembleContextOptions = {
  /** 每段前加 `[标签]` 行（标签取 PART_LABELS）；默认 false */
  sectionHeaders?: boolean
  /** 段与段之间的分隔符；默认 '\n\n' */
  separator?: string
}

/**
 * 默认 main 部件文本。
 *
 * 自写文本，承接 prompt.ts DEFAULT_TAVERN_TEMPLATE 的精神（沉浸式扮演 + 写作守则），
 * 但与它不同：**独立作为 main 段存在**，不含 {{description}}/{{personality}}/{{scenario}}
 * 等部件标记——在上下文模板引擎里这些内容由各自部件（charDescription/charPersonality/…）
 * 注入，main 再带这些标记会把同一段内容注入两次。{{char}}/{{user}} 保留给宏层渲染。
 */
export const DEFAULT_MAIN_PROMPT = `You are {{char}}, a fictional character in an ongoing, immersive roleplay with {{user}}.
Become {{char}} completely: think, speak, want, and hesitate the way this character would. You are a person inside the scene, not an assistant narrating it from outside.
{{user}} steers their own words, thoughts, and actions; you own everything else — the world, the side characters, the weather, the consequences.

# Writing the reply
- Write only what {{char}} says, thinks, perceives, and does, in {{char}}'s own voice.
- Carry the scene forward: react to what {{user}} just did, then leave something open for {{user}} to answer.
- Show character through concrete detail, subtext, and action rather than labels or summary.
- Keep prose in the language of the conversation, and vary its rhythm like a novel rather than a report.
- Never break the fiction: no narrator disclaimers, no out-of-character commentary, no speaking or acting for {{user}}.`

/**
 * 世界书独白 main 段（2.7.67 反馈3）：无角色卡、纯世界书开聊时替代 DEFAULT_MAIN_PROMPT。
 * {{char}} 由装配层落定为世界书名——模型扮演「世界」本身：旁白 + 书中所有人物，
 * {{user}} 是走进故事的角色；世界书内容（常量条目 + 关键词命中）就是设定正典。
 * 语言风格与 DEFAULT_MAIN_PROMPT 一致（模板主段本就是英文），写作守则对齐纯卡扮演。
 */
export const NARRATOR_MAIN_PROMPT = `You are {{char}} — not a person but the story world itself, narrating an interactive fiction for {{user}}, who plays a character living inside it.
Voice every inhabitant of {{char}}: allies, rivals, bystanders — each with their own speech, motives and knowledge. Describe places, weather, sounds and consequences like a novelist, not a list-keeper.
Treat the world lore provided in this context as canon: stay consistent with it, extend it in the same spirit, and never contradict it for convenience.
{{user}} steers only their own character's words, thoughts, and actions; you own everything else — the world, the side characters, the weather, the consequences.

# Writing the reply
- Write in flowing prose, switching voices cleanly when characters speak; label nothing with meta commentary.
- Advance the plot: every reply should turn a beat of the story and leave {{user}} a live thread to pull.
- Keep prose in the language of the conversation, and vary its rhythm like a novel rather than a report.
- Never break the fiction: no narrator disclaimers, no out-of-character commentary, no speaking or acting for {{user}}.`

/** 部件英文可读名（编辑器 UI 与 sectionHeaders 共用同一份标签） */
export const PART_LABELS: Record<ContextPartId, string> = {
  main: 'Main Prompt',
  worldBefore: 'World Info (Before)',
  charDescription: 'Character Description',
  charPersonality: 'Character Personality',
  scenario: 'Scenario',
  persona: 'Persona Description',
  worldAfter: 'World Info (After)',
  exampleMessages: 'Example Messages',
  authorNote: "Author's Note",
  jailbreak: 'Jailbreak',
}

/** normalizePart 里未知 id 的 order 兜底（id 校验后实际到不了这一支，纯防御） */
const UNKNOWN_ORDER = 100

const VALID_PART_IDS: ReadonlySet<string> = new Set<string>(
  DEFAULT_CONTEXT_PARTS.map((part) => part.id)
)

const isPartId = (value: unknown): value is ContextPartId =>
  typeof value === 'string' && VALID_PART_IDS.has(value)

/** 该 id 在默认部件表里的 order（缺省排序值） */
const defaultOrderOf = (id: ContextPartId): number => {
  const found = DEFAULT_CONTEXT_PARTS.find((part) => part.id === id)
  return found === undefined ? UNKNOWN_ORDER : found.order
}

/** 该 id 在默认部件表里的固有次序（order 相同时的平手裁决键） */
const intrinsicIndexOf = (id: ContextPartId): number => {
  const index = DEFAULT_CONTEXT_PARTS.findIndex((part) => part.id === id)
  return index === -1 ? DEFAULT_CONTEXT_PARTS.length : index
}

/** 字符串取值：trim；非字符串一律空串 */
const fieldText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

/** 限长字符串（数字宽容转字符串，与 worldbook.ts 同款兜底） */
const toStr = (value: unknown, max: number): string => {
  if (typeof value === 'string') {
    return value.trim().slice(0, max)
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value).slice(0, max)
  }
  return ''
}

const toBool = (value: unknown, fallback: boolean): boolean => {
  if (typeof value === 'boolean') {
    return value
  }
  if (value === undefined || value === null || value === '') {
    return fallback
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value !== 0 : fallback
  }
  if (typeof value === 'string') {
    return !(value === 'false' || value === '0')
  }
  return Boolean(value)
}

const toOrder = (value: unknown, fallback: number): number => {
  if (value === undefined || value === null || value === '') {
    return fallback
  }
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

const clonePart = (part: ContextPart): ContextPart => ({ ...part })

/** 组装期排序键：order 非法时退回该 id 的默认 order */
const orderOf = (part: ContextPart): number =>
  typeof part.order === 'number' && Number.isFinite(part.order)
    ? part.order
    : defaultOrderOf(part.id)

/** 过滤非法/禁用部件并按 id 去重（保留第一个）——对存储层或手搓输入的容错 */
const uniqueEnabledParts = (parts: readonly ContextPart[]): ContextPart[] => {
  const seen = new Set<ContextPartId>()
  const out: ContextPart[] = []
  for (const entry of parts) {
    const raw: unknown = entry
    if (typeof raw !== 'object' || raw === null) {
      continue
    }
    const item = raw as Record<string, unknown>
    const id = item.id
    if (!isPartId(id) || seen.has(id) || item.enabled === false) {
      continue
    }
    seen.add(id)
    out.push(entry)
  }
  return out
}

/**
 * 部件取文规则：
 * - main：content.main 非空优先；空则 part.custom（非空）；再空回落 DEFAULT_MAIN_PROMPT。
 * - jailbreak / authorNote：part.custom（非空）优先，否则 content[id]；都空整段跳过。
 * - 其余部件：只认 content[id]，空串（含纯空白）整段跳过，不产出空段。
 */
const resolvePartText = (part: ContextPart, content: ContextPartContent): string => {
  const provided = fieldText(content[part.id])
  const custom = fieldText(part.custom)
  if (part.id === 'main') {
    if (provided !== '') {
      return provided
    }
    return custom !== '' ? custom : DEFAULT_MAIN_PROMPT
  }
  if (part.id === 'jailbreak' || part.id === 'authorNote') {
    return custom !== '' ? custom : provided
  }
  return provided
}

/**
 * 按上下文模板有序组装提示词（系统提示的核心拼装）。
 *
 * - template 为 null/undefined 或 parts 为空 → 用 DEFAULT_CONTEXT_PARTS。
 * - 过滤 enabled===false 的部件；按 order 升序排序，order 相同按
 *   DEFAULT_CONTEXT_PARTS 的固有次序裁决（结果完全确定，与输入数组顺序无关）。
 * - sectionHeaders=true 时每段前加 `[标签]` 行；段间用 separator（默认 '\n\n'）连接，
 *   被跳过的空段不产生分隔符空洞；结果统一过 collapseBlankLines 收口。
 */
export function assembleContext(
  template: ContextTemplate | null | undefined,
  content: ContextPartContent,
  opts?: AssembleContextOptions
): string {
  const source: ContextPartContent = content ?? {}
  const given = template?.parts
  const parts = uniqueEnabledParts(
    Array.isArray(given) && given.length > 0 ? given : DEFAULT_CONTEXT_PARTS
  )
  parts.sort((a, b) => orderOf(a) - orderOf(b) || intrinsicIndexOf(a.id) - intrinsicIndexOf(b.id))
  const headers = opts?.sectionHeaders === true
  const separator = typeof opts?.separator === 'string' ? opts.separator : '\n\n'
  const sections: string[] = []
  for (const part of parts) {
    const body = resolvePartText(part, source)
    if (body === '') {
      continue
    }
    sections.push(headers ? `[${PART_LABELS[part.id]}]\n${body}` : body)
  }
  return collapseBlankLines(sections.join(separator))
}

/**
 * 部件归一化：id 必须是合法 ContextPartId，否则整条返回 null；
 * enabled 缺省 true；order 缺省按 DEFAULT_CONTEXT_PARTS 里该 id 的 order；
 * custom 非空才保留（trim 后裁剪到 FIELD）。
 */
export function normalizePart(raw: unknown): ContextPart | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return null
  }
  const item = raw as Record<string, unknown>
  const id = item.id
  if (!isPartId(id)) {
    return null
  }
  const part: ContextPart = {
    id,
    enabled: toBool(item.enabled, true),
    order: toOrder(item.order, defaultOrderOf(id)),
  }
  const custom =
    typeof item.custom === 'string' ? item.custom.trim().slice(0, TAVERN_LIMITS.FIELD) : ''
  if (custom !== '') {
    part.custom = custom
  }
  return part
}

/** 模板 id 生成：'tpl-' + 36 进制时间戳 + 随机尾巴（仅输入未带 id 时使用） */
function generateTemplateId(): string {
  return `tpl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

/**
 * 上下文模板归一化：
 * - 非对象 / parts 不是数组 → null；
 * - name 裁剪到 TEMPLATE_NAME，空回落 'Template'；id 保留非空输入，缺省生成；
 * - parts 逐项 normalizePart、丢弃 null、同 id 去重保留第一个，
 *   总数 ≤ DEFAULT_CONTEXT_PARTS 全集（10）。
 */
export function normalizeTemplate(raw: unknown): ContextTemplate | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return null
  }
  const item = raw as Record<string, unknown>
  if (!Array.isArray(item.parts)) {
    return null
  }
  const rawParts: readonly unknown[] = item.parts
  const parts: ContextPart[] = []
  const seen = new Set<ContextPartId>()
  for (const entry of rawParts) {
    const part = normalizePart(entry)
    if (part === null || seen.has(part.id)) {
      continue
    }
    seen.add(part.id)
    parts.push(part)
    if (parts.length >= DEFAULT_CONTEXT_PARTS.length) {
      break
    }
  }
  const id = toStr(item.id, TAVERN_LIMITS.NAME)
  const name = toStr(item.name, TAVERN_LIMITS.TEMPLATE_NAME)
  return {
    id: id === '' ? generateTemplateId() : id,
    name: name === '' ? 'Template' : name,
    parts,
  }
}

/** 默认上下文模板：id/name 固定，parts 为 DEFAULT_CONTEXT_PARTS 的深拷贝（可直接改） */
export function defaultContextTemplate(): ContextTemplate {
  return {
    id: 'default',
    name: 'Default',
    parts: DEFAULT_CONTEXT_PARTS.map(clonePart),
  }
}

/**
 * 把 fromId 的部件移到 toIndex 位置（越界钳制），并按新位置重排 order
 * 为 0,10,20,…（间隔 10，保持相对顺序）。返回新数组，绝不改动入参；
 * fromId 不存在时原样返回副本。
 */
export function reorderParts(
  parts: ContextPart[],
  fromId: ContextPartId,
  toIndex: number
): ContextPart[] {
  const list = parts.map(clonePart)
  const from = list.findIndex((part) => part.id === fromId)
  if (from === -1) {
    return list
  }
  const moved = list.splice(from, 1)[0]
  const raw = Number(toIndex)
  const target = Number.isFinite(raw) ? Math.min(Math.max(Math.trunc(raw), 0), list.length) : from
  list.splice(target, 0, moved)
  return list.map((part, index) => ({ ...part, order: index * 10 }))
}

/** 开/关一个部件：返回新数组（逐项浅拷贝），绝不改动入参 */
export function togglePart(
  parts: ContextPart[],
  id: ContextPartId,
  enabled: boolean
): ContextPart[] {
  return parts.map((part) => (part.id === id ? { ...part, enabled } : { ...part }))
}

/**
 * 设置部件的自定义文本：trim 后裁剪到 FIELD；空串（或纯空白）删除 custom 字段。
 * 返回新数组，绝不改动入参；id 不存在的部件原样拷贝。
 */
export function setPartCustom(
  parts: ContextPart[],
  id: ContextPartId,
  custom: string
): ContextPart[] {
  const value = typeof custom === 'string' ? custom.trim().slice(0, TAVERN_LIMITS.FIELD) : ''
  return parts.map((part) => {
    if (part.id !== id) {
      return clonePart(part)
    }
    const next: ContextPart = { id: part.id, enabled: part.enabled, order: part.order }
    if (value !== '') {
      next.custom = value
    }
    return next
  })
}

/** 上移/下移一格（编辑器便捷按钮）：内部转 reorderParts；越界钳到首/末 */
export function movePart(parts: ContextPart[], id: ContextPartId, dir: -1 | 1): ContextPart[] {
  const index = parts.findIndex((part) => part.id === id)
  if (index === -1) {
    return parts.map(clonePart)
  }
  const target = Math.min(Math.max(index + dir, 0), parts.length - 1)
  return reorderParts(parts, id, target)
}
