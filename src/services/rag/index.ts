import { create } from 'zustand'
import { chunkText } from './chunk.js'
import { ragAll, ragClear, ragDeleteIds, ragPut } from './db.js'
import { metaGet, metaSet } from './db.js'
import type { RagChunkRecord } from './db.js'
import { embedTexts, embedWebgpu, EMBED_DIM, semanticWanted } from './embeddings.js'
import { decodeVector, dequantize, hashEmbed, topK, quantize, encodeVector, HASH_DIM } from './vectors.js'
import type { Scored } from './vectors.js'
import { listWorkspaceFiles, isTextFile } from '../workspace/store.js'
import { loadAllSessions, loadSessionSummaries } from '../chat/db.js'
import { getVisibleMessages } from '../chat/branches.js'
import { useSavedMemories } from '../chat/savedMemory.js'
import { useMemoryBank } from '../chat/memoryBank.js'
import { useSettings } from '../settings.js'

/**
 * 本地 RAG 索引编排（2.7.67 需求2）：把工作区文件与聊天历史切成块、嵌入入库、
 * 按余弦检索。设计取向：
 * - 全本地：权重下载走 web-llm 的 Cache Storage，索引落 IndexedDB（见 db.ts），
 *   没有任何远端 embedding API——「语义记忆」如果依赖云端就名不副实。
 * - 增量：比对 doc.updatedAt 与已存块的文档指纹，只有变化的文档才重新嵌入；
 *   语义端每批 8 条，重建一轮的成本集中在首次。
 * - 双后端共存：backend 随块入库，检索按组各配一份查询向量再合并，
 *   用户中途开/关语义端不会让旧索引作废，只是新块落在另一个组里。
 * - 上限硬闸：总块数 MAX_CHUNKS 封顶，超出按最旧 indexedAt 淘汰，本地存储不失控。
 *
 * 依赖方向：可 import settings / workspace / chat-db / branches；禁止 import
 * services/agent（工具层反向依赖本模块）与 chat/store（避免会话写路径被索引拖累）。
 */

export const RAG_LIMITS = {
  /** 全库块数上限（384 维 int8 ≈ 400B/块 + 文本，8000 块 < 20MB） */
  MAX_CHUNKS: 8000,
  /** 每会话最多索引最近多少轮 */
  MAX_ROUNDS_PER_CHAT: 160,
  /** 单文件超过此字符数只取前缀（巨型导出文件没必要全嵌入） */
  MAX_DOC_CHARS: 160_000,
  /** 检索命中里单条展示片段的长度 */
  SNIPPET: 320,
} as const

export type RagDoc = {
  id: string
  /** memory = 长期记忆条目（mem:）与网状节点（node:）——2.7.67 RAG×记忆耦合 */
  kind: 'workspace' | 'chat' | 'memory'
  title: string
  updatedAt: number
  text: string
}

export type RagHit = {
  record: RagChunkRecord
  score: number
}

export type RagState = {
  /** 索引是否正在构建（工具执行与设置页共用同一把锁） */
  building: boolean
  /** 最近一次构建进度 0..1 */
  progress: number
  progressText: string
  chunkCount: number
  workspaceDocs: number
  chatDocs: number
  /** 分后端的块数，设置页展示「语义 N · 哈希 M」 */
  byBackend: Record<'webgpu' | 'hash', number>
  lastBuildAt: number
  lastError: string
/** 工作区文件保存 / 会话删除后的脏标记（签名比对是权威，这里只是 UI 快捷态） */
  dirty: boolean
}

export const useRag = create<RagState>(() => ({
  building: false,
  progress: 0,
  progressText: '',
  chunkCount: 0,
  workspaceDocs: 0,
  chatDocs: 0,
  byBackend: { webgpu: 0, hash: 0 },
  lastBuildAt: 0,
  lastError: '',
  dirty: true,
}))

export const ragRefreshStats = async (): Promise<void> => {
  const rows = await ragAll()
  const byBackend = { webgpu: 0, hash: 0 }
  const workspaceDocs = new Set<string>()
  const chatDocs = new Set<string>()
  for (const row of rows) {
    byBackend[row.backend === 'webgpu' ? 'webgpu' : 'hash'] += 1
    if (row.kind === 'workspace') {
      workspaceDocs.add(row.docId)
    } else {
      chatDocs.add(row.docId)
    }
  }
  useRag.setState({
    chunkCount: rows.length,
    workspaceDocs: workspaceDocs.size,
    chatDocs: chatDocs.size,
    byBackend,
  })
}

// ---------- 文档收集 ----------

/**
 * 记忆双库并入语义索引（2.7.67 耦合需求）：
 * - 长期记忆（savedMemory，仅启用条目）→ docId `mem:<id>`；
 * - 网状记忆节点（memoryBank）→ docId `node:<id>`，标题取节点标题。
 * 每条目/节点通常 1 块，天然是语义检索与「检索→回生成」闭环的单元。
 * 只读它们的 zustand 状态，不回写——耦合方向永远是 记忆→索引 + 索引结果→用户确认后新建记忆。
 */
function collectMemoryDocs(): RagDoc[] {
  const docs: RagDoc[] = []
  for (const item of useSavedMemories.getState().items) {
    if (!item.enabled || item.content.trim() === '') {
      continue
    }
    docs.push({
      id: `mem:${item.id}`,
      kind: 'memory',
      title: item.content.replace(/\s+/g, ' ').slice(0, 40),
      updatedAt: item.updatedAt,
      text: item.content,
    })
  }
  for (const node of useMemoryBank.getState().nodes) {
    const text = `${node.title ? `${node.title}\n` : ''}${node.content}`.trim()
    if (text === '') {
      continue
    }
    docs.push({
      id: `node:${node.id}`,
      kind: 'memory',
      title: node.title || node.content.replace(/\s+/g, ' ').slice(0, 40),
      updatedAt: node.updatedAt,
      text,
    })
  }
  return docs
}

/** 助手消息取正文块（思考块不进索引：那是过程噪声，检索要的是落库回答） */
function assistantText(message: { role: string; blocks?: readonly unknown[] }): string {
  if (message.role !== 'assistant') {
    return ''
  }
  return (message.blocks ?? [])
    .map((block) => {
      const record = block as { type?: string; text?: string }
      return record.type === 'text' ? (record.text ?? '') : ''
    })
    .join('\n')
}

export async function collectDocs(): Promise<RagDoc[]> {
  const docs: RagDoc[] = []
  for (const file of listWorkspaceFiles()) {
    if (!isTextFile(file) || file.content.trim() === '') {
      continue
    }
    docs.push({
      id: `wsp:${file.path}`,
      kind: 'workspace',
      title: file.path,
      updatedAt: file.updatedAt,
      text: file.content.slice(0, RAG_LIMITS.MAX_DOC_CHARS),
    })
  }
  if (useSettings.getState().ragIndexChats) {
    const sessions = await loadAllSessions()
    for (const session of sessions) {
      if (session.archived) {
        continue
      }
      const messages = getVisibleMessages(session)
      const recent = messages.slice(-RAG_LIMITS.MAX_ROUNDS_PER_CHAT)
      const parts: string[] = []
      const offset = messages.length - recent.length
      recent.forEach((message, index) => {
        if (message.role === 'user') {
          parts.push(`round ${offset + index + 1} (user):\n${message.content}`)
        } else {
          const text = assistantText(message)
          if (text.trim() !== '') {
            parts.push(`round ${offset + index + 1} (assistant):\n${text}`)
          }
        }
      })
      const text = parts.join('\n\n').trim()
      if (text === '') {
        continue
      }
      docs.push({
        id: `chat:${session.id}`,
        kind: 'chat',
        title: session.title || '（未命名会话）',
        updatedAt: session.updatedAt,
        text: text.slice(0, RAG_LIMITS.MAX_DOC_CHARS),
      })
    }
  }
  docs.push(...collectMemoryDocs())
  return docs
}

// ---------- 文档签名 ----------

/**
 * 轻量签名：只看「会进索引的文档集合 + 更新时间 + 索引范围开关」，
 * 不读任何正文（工作区文件列表是内存态，聊天走 summaries 一次 IDB 读）。
 * 检索前用它决定要不要增量重建，避免每次工具调用都全量 collectDocs。
 */
export async function computeSignature(): Promise<string> {
  const parts: string[] = [useSettings.getState().ragIndexChats ? 'c1' : 'c0']
  const files = listWorkspaceFiles()
    .filter((file) => isTextFile(file) && file.content.trim() !== '')
    .map((file) => `wsp:${file.path}@${file.updatedAt}`)
    .sort()
  parts.push(...files)
  // 记忆双库进签名（2.7.67 耦合）：条目/节点增删改都会让检索自动增量重建
  parts.push(
    ...useSavedMemories
      .getState()
      .items.filter((item) => item.enabled)
      .map((item) => `mem:${item.id}@${item.updatedAt}`)
      .sort()
  )
  parts.push(
    ...useMemoryBank
      .getState()
      .nodes.map((node) => `node:${node.id}@${node.updatedAt}`)
      .sort()
  )
  if (useSettings.getState().ragIndexChats) {
    try {
      const sessions = await loadSessionSummaries()
      parts.push(
        ...sessions
          .filter((session) => !session.archived)
          .map((session) => `chat:${session.id}@${session.updatedAt}`)
          .sort()
      )
    } catch {
      // IDB 炸了（隐私模式 / WebView 限制）也不能让检索入口抛错：签名退化为固定值，
      // 聊天组保持上次状态，工作区组照常工作
      parts.push('chat:unavailable')
    }
  }
  return parts.join('|')
}

// ---------- 构建 ----------

let buildPromise: Promise<void> | null = null

export const buildIndex = (
  onProgress?: (done: number, total: number, label: string) => void
): Promise<void> => {
  if (useRag.getState().building) {
    return buildPromise ?? Promise.resolve()
  }
  buildPromise = doBuild(onProgress).finally(() => {
    useRag.setState({ building: false })
    buildPromise = null
  })
  return buildPromise
}

async function doBuild(
  onProgress?: (done: number, total: number, label: string) => void
): Promise<void> {
  useRag.setState({ building: true, progress: 0, progressText: '', lastError: '' })
  try {
    const docs = await collectDocs()
    const existing = await ragAll()
    const byDoc = new Map<string, RagChunkRecord[]>()
    for (const row of existing) {
      const list = byDoc.get(row.docId) ?? []
      list.push(row)
      byDoc.set(row.docId, list)
    }
    const docIds = new Set(docs.map((doc) => doc.id))
    // 删除已消失文档的块
    const staleIds: string[] = []
    for (const [docId, rows] of byDoc) {
      if (!docIds.has(docId)) {
        staleIds.push(...rows.map((row) => row.id))
      }
    }
    await ragDeleteIds(staleIds)

    // 计划阶段：算出所有需要嵌入的新文本（跳过 updatedAt 未变的整篇）
    type PlanItem = { doc: RagDoc; text: string; index: number }
    const plan: PlanItem[] = []
    for (const doc of docs) {
      const rows = byDoc.get(doc.id) ?? []
      const same =
        rows.length > 0 &&
        rows.every((row) => row.docUpdatedAt === doc.updatedAt) &&
        rows.length === countExpectedChunks(doc.text)
      if (same) {
        continue
      }
      const chunks = chunkText(doc.text)
      await ragDeleteIds(rows.map((row) => row.id))
      chunks.forEach((text, index) => plan.push({ doc, text, index }))
    }

    // 嵌入阶段：语义优先，一批一批来；哈希端按同一接口统一处理
    const total = plan.length
    let done = 0
    const records: RagChunkRecord[] = []
    const BATCH = 24
    for (let at = 0; at < plan.length; at += BATCH) {
      const batch = plan.slice(at, at + BATCH)
      const result = await embedTexts(
        batch.map((item) => item.text),
        (inner, innerTotal, label) => {
          onProgress?.(done + Math.round((inner / Math.max(1, innerTotal)) * batch.length), total, label)
        }
      )
      batch.forEach((item, i) => {
        const vector = result.vectors[i] ?? hashEmbed(item.text, HASH_DIM)
        records.push({
          id: `${item.doc.id}#${item.index}`,
          docId: item.doc.id,
          kind: item.doc.kind,
          title: item.doc.title,
          docUpdatedAt: item.doc.updatedAt,
          chunkIndex: item.index,
          text: item.text.slice(0, 4096),
          backend: result.backend,
          dim: result.dim,
          vec: encodeVector(quantize(vector).data),
          indexedAt: Date.now(),
        })
      })
      done += batch.length
      onProgress?.(done, total, '')
      await ragPut(records.splice(0, records.length))
    }

    // 容量硬闸：超上限按最旧淘汰
    let rows = await ragAll()
    if (rows.length > RAG_LIMITS.MAX_CHUNKS) {
      rows = rows.sort((a, b) => a.indexedAt - b.indexedAt)
      const overflow = rows.slice(0, rows.length - RAG_LIMITS.MAX_CHUNKS)
      await ragDeleteIds(overflow.map((row) => row.id))
    }
    await ragRefreshStats()
    await metaSet('sig', await computeSignature())
    useRag.setState({ lastBuildAt: Date.now(), dirty: false, progress: 1, progressText: '' })
  } catch (error) {
    useRag.setState({
      lastError: error instanceof Error ? error.message : String(error),
      progressText: '',
    })
  }
}

/** 与 chunkText 一致的预期块数（增量判断用），文档未变时避免逐块比对 */
function countExpectedChunks(text: string): number {
  return chunkText(text).length
}

/** 只清内存态与库，供设置页「清空索引」 */
export async function clearRagIndex(): Promise<void> {
  await ragClear()
  useRag.setState({
    chunkCount: 0,
    workspaceDocs: 0,
    chatDocs: 0,
    byBackend: { webgpu: 0, hash: 0 },
    lastBuildAt: 0,
    dirty: true,
  })
}

// ---------- 检索 ----------

export type SearchOptions = {
  scope?: 'all' | 'workspace' | 'chat' | 'memory'
  topK?: number
  minScore?: number
  onProgress?: (done: number, total: number, label: string) => void
}

/**
 * 语义检索主入口。行数为零时先尝试增量构建（工具首用即索引）；
 * 之后仅在脏标记存在且轻量可补时重建，检索调用本身不阻塞超过一批。
 */
export async function searchRag(query: string, options: SearchOptions = {}): Promise<RagHit[]> {
  const q = query.trim()
  if (q === '') {
    return []
  }
  let rows = await ragAll()
  // 空库、或签名过期（文件/会话自上次构建后有变化）→ 增量重建；签名缺失保守重建一次
  const signature = await computeSignature()
  const storedSig = await metaGet('sig')
  if (rows.length === 0 || storedSig !== signature) {
    await buildIndex(options.onProgress)
    rows = await ragAll()
  }
  const scope = options.scope ?? 'all'
  rows = rows.filter((row) => {
    if (scope === 'all') {
      return true
    }
    if (scope === 'workspace' || scope === 'chat') {
      return row.kind === scope
    }
    return row.kind === 'memory'
  })
  const topN = options.topK ?? useSettings.getState().ragTopK
  const minScore = options.minScore ?? 0.08
  const hits: RagHit[] = []
  // 按后端分组检索：语义组用模型查询向量（拿不到就退回哈希组单查），哈希组永远可查
  const hashRows = rows.filter((row) => row.backend === 'hash')
  const gpuRows = rows.filter((row) => row.backend === 'webgpu')
  if (hashRows.length > 0) {
    const queryVector = hashEmbed(q, HASH_DIM)
    hits.push(
      ...scoreGroup(hashRows, queryVector, topN, minScore)
    )
  }
  if (gpuRows.length > 0) {
    const queryVectors = await embedGpuQuery(q)
    if (queryVectors) {
      hits.push(...scoreGroup(gpuRows, queryVectors, topN, minScore))
    } else if (hashRows.length === 0) {
      // 库里有语义块但模型暂时加载不上：现场用哈希后端补一份轻量索引不可取
      // （维度不同），直接把语义块用查询关键词做包含匹配兜底，保证工具不空手而归
      hits.push(...keywordFallback(gpuRows, q, topN))
    }
  }
  hits.sort((a, b) => b.score - a.score)
  // 同一文档最多占一半名额，避免一个文件刷屏
  const perDoc = new Map<string, number>()
  const limited: RagHit[] = []
  for (const hit of hits) {
    const used = perDoc.get(hit.record.docId) ?? 0
    if (used >= Math.max(2, Math.ceil(topN / 2))) {
      continue
    }
    perDoc.set(hit.record.docId, used + 1)
    limited.push(hit)
    if (limited.length >= topN) {
      break
    }
  }
  return limited
}

async function embedGpuQuery(q: string): Promise<Float32Array | null> {
  if (!semanticWanted()) {
    return null
  }
  const vectors = await embedWebgpu([q])
  return vectors && vectors.length ? vectors[0] : null
}

function scoreGroup(
  rows: readonly RagChunkRecord[],
  query: Float32Array,
  k: number,
  minScore: number
): RagHit[] {
  const scored: Scored<RagChunkRecord>[] = topK(
    query,
    rows,
    (row) => dequantize({ data: decodeVector(row.vec), scale: 1 / 127 }, row.dim),
    k,
    minScore
  )
  return scored.map((entry) => ({ record: entry.item, score: entry.score }))
}

/** 语义块临时不可用时的兜底：关键词包含计分，诚实标注低置信 */
function keywordFallback(rows: readonly RagChunkRecord[], q: string, k: number): RagHit[] {
  const words = q
    .toLowerCase()
    .split(/\s+/)
    .filter((word) => word.length >= 2)
    .slice(0, 8)
  if (words.length === 0) {
    return []
  }
  const scored: RagHit[] = []
  for (const row of rows) {
    const lower = row.text.toLowerCase()
    let matched = 0
    for (const word of words) {
      if (lower.includes(word)) {
        matched += 1
      }
    }
    if (matched > 0) {
      scored.push({ record: row, score: (matched / words.length) * 0.6 })
    }
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, k)
}

/**
 * 索引浏览器数据源（2.7.67 耦合需求「用户可直接查看」）：按文档聚合块，
 * 标题/来源/块数/后端一览；chunks 带正文供展开细看。
 */
export type RagDocView = {
  docId: string
  kind: RagChunkRecord['kind']
  title: string
  updatedAt: number
  backend: string
  chunks: { index: number; text: string }[]
}

export async function listDocuments(): Promise<RagDocView[]> {
  const rows = await ragAll()
  const byDoc = new Map<string, RagDocView>()
  for (const row of rows) {
    const doc = byDoc.get(row.docId) ?? {
      docId: row.docId,
      kind: row.kind,
      title: row.title,
      updatedAt: row.docUpdatedAt,
      backend: row.backend,
      chunks: [],
    }
    doc.chunks.push({ index: row.chunkIndex, text: row.text })
    byDoc.set(row.docId, doc)
  }
  return [...byDoc.values()]
    .map((doc) => ({ ...doc, chunks: doc.chunks.sort((a, b) => a.index - b.index) }))
    .sort((a, b) => b.updatedAt - a.updatedAt)
}

/** 语义端维度常量透出，设置页提示文案用 */
export const RAG_DIMS = { webgpu: EMBED_DIM, hash: HASH_DIM } as const
