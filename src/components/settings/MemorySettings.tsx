import clsx from 'clsx'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import {
  addSavedMemory,
  clearSavedMemories,
  deleteSavedMemory,
  toggleSavedMemory,
  updateSavedMemory,
  useSavedMemories,
} from '../../services/chat/savedMemory.js'
import {
  addMemoryNode,
  clearMemoryBank,
  deleteMemoryNode,
  linkMemoryBankByTags,
  searchMemoryBank,
  unlinkMemoryBankByTags,
  updateMemoryNode,
  memoryBankStats,
  useMemoryBank,
  type MemoryEdge,
  type MemoryNode,
  type MemorySearchDebug,
} from '../../services/chat/memoryBank.js'
import {
  applyMemoryArchive,
  buildMemoryArchive,
  parseMemoryArchive,
  type ImportMode,
  type MemoryArchive,
} from '../../services/chat/memoryArchive.js'
import {
  setAutoExtractMemory,
  setMemoryExtractEngine,
  setMemoryUpdateNotice,
  setMemoryBankDimension,
  setMemoryBankEnabled,
  setMemoryBankTagExpansion,
  setMemoryBankLimit,
  setMemoryBankThreshold,
  setMemoryBankWeight,
  setSavedMemoryEnabled,
  setCrossChatMemory,
  setCrossChatMemoryLimit,
  setCrossChatMemoryScope,
  setCrossChatMemorySessionIds,
  toggleCrossChatMemorySession,
  useSettings,
} from '../../services/settings.js'
import {
  setRagEnabled,
  setRagSemantic,
  setRagIndexChats,
  setRagTopK,
} from '../../services/settings.js'
import {
  buildIndex,
  clearRagIndex,
  ragRefreshStats,
  useRag,
} from '../../services/rag/index.js'
import { listDocuments, searchRag } from '../../services/rag/index.js'
import type { RagDocView, RagHit } from '../../services/rag/index.js'
import {
  disposeEmbedEngine,
  resetEmbedFailure,
  semanticPossible,
} from '../../services/rag/embeddings.js'
import { Button } from '../base/Button.js'
import { IconButton } from '../base/IconButton.js'
import { ParamControl } from './ParamControls.js'
import { Select } from '../base/Select.js'
import { Switch } from '../base/Switch.js'
import { Modal } from '../base/Modal.js'
import {
  IconCloseOutline16,
  IconEditOutline16,
  IconSearchOutline16,
  IconTrashOutline16,
} from '../base/icons.js'
import { showToast } from '../base/toastState.js'
import { isLocalModel } from '../../services/local/catalog.js'
import { lastLocalModelSelection } from '../../services/local/store.js'
import { useChatStore } from '../../services/chat/store.js'
import { formatDate } from '../../utils/format.js'
import styles from './MemorySettings.module.css'

const DIMENSIONS = [64, 128, 256, 384, 768]

const score = (value: number): string => value.toFixed(2)

/** 简单力导向布局，最多渲染 80 个节点，避免大图卡顿 */
const layoutGraph = (nodes: MemoryNode[], edges: MemoryEdge[]) => {
  const width = 640
  const height = 280
  const visible = nodes.slice(0, 80)
  const positions = new Map<string, { x: number; y: number }>()
  visible.forEach((node, index) => {
    const angle = (index / Math.max(1, visible.length)) * Math.PI * 2
    positions.set(node.id, {
      x: width / 2 + Math.cos(angle) * 200,
      y: height / 2 + Math.sin(angle) * 100,
    })
  })
  const pairs = edges.filter((edge) => positions.has(edge.sourceId) && positions.has(edge.targetId))
  for (let iteration = 0; iteration < 60; iteration += 1) {
    const ids = [...positions.keys()]
    for (let i = 0; i < ids.length; i += 1) {
      for (let j = i + 1; j < ids.length; j += 1) {
        const a = positions.get(ids[i])
        const b = positions.get(ids[j])
        if (!a || !b) {
          continue
        }
        const dx = a.x - b.x
        const dy = a.y - b.y
        const distance = Math.max(8, Math.hypot(dx, dy))
        const force = 6000 / (distance * distance)
        const ux = (dx / distance) * force
        const uy = (dy / distance) * force
        a.x += ux
        a.y += uy
        b.x -= ux
        b.y -= uy
      }
    }
    for (const edge of pairs) {
      const a = positions.get(edge.sourceId)
      const b = positions.get(edge.targetId)
      if (!a || !b) {
        continue
      }
      const dx = b.x - a.x
      const dy = b.y - a.y
      const distance = Math.max(1, Math.hypot(dx, dy))
      const force = (distance - 90) * 0.004 * (0.4 + edge.weight)
      const ux = (dx / distance) * force
      const uy = (dy / distance) * force
      a.x += ux
      a.y += uy
      b.x -= ux
      b.y -= uy
    }
    for (const point of positions.values()) {
      point.x += (width / 2 - point.x) * 0.003
      point.y += (height / 2 - point.y) * 0.003
      point.x = Math.min(width - 24, Math.max(24, point.x))
      point.y = Math.min(height - 24, Math.max(24, point.y))
    }
  }
  return { visible, positions }
}

/**
 * RAG 检索与索引浏览器（2.7.67 RAG×记忆耦合）：
 * - 检索：输入查询 + 范围（全部 / 工作区 / 聊天 / 记忆），命中带来源徽标、相似度与片段；
 * - 生成：每条命中一键「存为长期记忆」或「生成网状节点」（节点沿用当前维度与标签连边设置）；
 *   写回后文档签名变化，下一次检索自动把新记忆纳入索引——检索 → 生成 → 再检索闭环；
 * - 查看：索引浏览器按文档聚合全部块（来源 / 块数 / 后端 / 更新时间），展开逐块读原文。
 * 只读记忆两库的 zustand 状态做索引、经用户确认后才写回，热路径注入逻辑一律不动。
 */
const RagExplorer = () => {
  const t = useTranslate()
  const settings = useSettings()
  const ragState = useRag()
  const [query, setQuery] = useState('')
  const [scope, setScope] = useState<'all' | 'workspace' | 'chat' | 'memory'>('all')
  const [searching, setSearching] = useState(false)
  const [hits, setHits] = useState<RagHit[] | null>(null)
  const [searchError, setSearchError] = useState('')
  const [docs, setDocs] = useState<RagDocView[] | null>(null)
  const [docsOpen, setDocsOpen] = useState(false)
  const [expanded, setExpanded] = useState('')
  const badge = (row: { kind: string; docId: string }) =>
    row.kind === 'workspace'
      ? t('ragBadgeWorkspace')
      : row.kind === 'chat'
        ? t('ragBadgeChat')
        : row.docId.startsWith('node:')
          ? t('ragBadgeNode')
          : t('ragBadgeSaved')
  const runSearch = () => {
    const q = query.trim()
    if (q === '' || searching) {
      return
    }
    setSearching(true)
    setSearchError('')
    void searchRag(q, { scope })
      .then(setHits)
      .catch((error) =>
        setSearchError(
          t('ragSearchFailed', {
            reason: error instanceof Error ? error.message : String(error),
          })
        )
      )
      .finally(() => setSearching(false))
  }
  const toSaved = (hit: RagHit) => {
    const item = addSavedMemory(hit.record.text.slice(0, 1800))
    showToast({ key: item ? 'ragHitSaved' : 'ragHitFailed' })
  }
  const toNode = (hit: RagHit) => {
    const node = addMemoryNode(
      {
        title: hit.record.title.slice(0, 60),
        content: hit.record.text.slice(0, 8000),
        tags: [badge(hit.record)],
      },
      settings.memoryBankDimension,
      settings.memoryBankTagExpansion
    )
    showToast({ key: node ? 'ragHitNodeAdded' : 'ragHitFailed' })
  }
  return (
    <>
      <div className={styles.addCard}>
        <input
          className={styles.input}
          value={query}
          placeholder={t('ragSearchPlaceholder')}
          aria-label={t('ragSearchButton')}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              runSearch()
            }
          }}
        />
        <div className={styles.scopePills}>
          {(['all', 'workspace', 'chat', 'memory'] as const).map((value) => (
            <button
              key={value}
              type="button"
              className={clsx(styles.scopePill, scope === value && styles.scopePillActive)}
              onClick={() => setScope(value)}
            >
              {t(`ragScope_${value}`)}
            </button>
          ))}
        </div>
        <div className={styles.addRow}>
          <Button size="m" variant="primary" disabled={searching || query.trim() === ''} onClick={runSearch}>
            {searching ? t('ragSearching') : t('ragSearchButton')}
          </Button>
          <Button
            size="m"
            variant="outlined"
            onClick={() => {
              const next = !docsOpen
              setDocsOpen(next)
              if (next) {
                void listDocuments().then(setDocs)
              }
            }}
          >
            {docsOpen ? t('ragBrowserCollapse') : t('ragBrowserButton')}
          </Button>
        </div>
        <div className={styles.hint}>{t('ragExplorerHint')}</div>
        {searchError !== '' ? <div className={styles.hint}>{searchError}</div> : null}
        {hits !== null ? (
          hits.length === 0 ? (
            <div className={styles.empty}>{t('ragNoHits')}</div>
          ) : (
            <div className={styles.list}>
              {hits.map((hit) => (
                <div key={hit.record.id} className={styles.node}>
                  <div className={styles.nodeHead}>
                    <span className={styles.chip}>{badge(hit.record)}</span>
                    <span className={styles.nodeTitle}>{hit.record.title}</span>
                    <span className={styles.meta}>{Math.round(hit.score * 100)}%</span>
                  </div>
                  <div className={styles.nodeContent}>
                    {hit.record.text.replace(/\s+/g, ' ').slice(0, 240)}
                  </div>
                  {/* 2.7.68 反馈1：手机端 nodeHead 一行塞不下四个元素，按钮被裁掉——
                      操作移到行底独立按钮区，允许换行 */}
                  <div className={styles.editActions}>
                    <button type="button" className={styles.link} onClick={() => toSaved(hit)}>
                      {t('ragHitToSaved')}
                    </button>
                    <button type="button" className={styles.link} onClick={() => toNode(hit)}>
                      {t('ragHitToNode')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : null}
      </div>
      {docsOpen ? (
        <div className={styles.list}>
          {docs === null ? (
            <div className={styles.empty}>{t('ragSearching')}</div>
          ) : docs.length === 0 ? (
            <div className={styles.empty}>{t('ragBrowserEmpty')}</div>
          ) : (
            docs.map((doc) => (
              <div key={doc.docId} className={styles.node}>
                <button
                  type="button"
                  className={styles.nodeHead}
                  onClick={() => setExpanded(expanded === doc.docId ? '' : doc.docId)}
                >
                  <span className={styles.chip}>{badge(doc)}</span>
                  <span className={styles.nodeTitle}>{doc.title}</span>
                  <span className={styles.meta}>
                    {t('ragBrowserChunks', { count: doc.chunks.length })} · {doc.backend} ·{' '}
                    {new Date(doc.updatedAt).toLocaleDateString()}
                  </span>
                </button>
                {expanded === doc.docId
                  ? doc.chunks.map((chunk) => (
                      <div key={chunk.index} className={styles.nodeContent}>
                        <span className={styles.meta}>#{chunk.index + 1}</span>{' '}
                        {chunk.text.slice(0, 800)}
                        {chunk.text.length > 800 ? '…' : ''}
                      </div>
                    ))
                  : null}
              </div>
            ))
          )}
          <div className={styles.hint}>
            {t('ragStatusChunks')}: {ragState.chunkCount}
          </div>
        </div>
      ) : null}
    </>
  )
}

/** 标签归一化：与 memoryBank 里连边用的口径一致，全角 / 大小写 / 空白差异都视为同一个标签 */
const normalizeTag = (tag: string): string => tag.normalize('NFKC').trim().toLowerCase()

const formatBytes = (bytes: number): string =>
  bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`

const MemoryGraph = ({
  nodes,
  edges,
  selectedId,
  highlight,
  onSelect,
}: {
  nodes: MemoryNode[]
  edges: MemoryEdge[]
  selectedId: string | null
  /** 筛选命中集合：传 null 表示没有筛选，全部正常显示 */
  highlight?: Set<string> | null
  onSelect: (id: string | null) => void
}) => {
  const t = useTranslate()
  const { visible, positions } = useMemo(() => layoutGraph(nodes, edges), [nodes, edges])
  const visibleIds = new Set(visible.map((node) => node.id))
  const visibleEdges = edges.filter(
    (edge) => visibleIds.has(edge.sourceId) && visibleIds.has(edge.targetId)
  )
  const degree = new Map<string, number>()
  for (const edge of visibleEdges) {
    degree.set(edge.sourceId, (degree.get(edge.sourceId) ?? 0) + 1)
    degree.set(edge.targetId, (degree.get(edge.targetId) ?? 0) + 1)
  }
  return (
    <div className={styles.graphWrap}>
      <svg
        className={styles.graph}
        viewBox="0 0 640 280"
        role="img"
        aria-label={t('memoryGraphTitle')}
        onClick={() => onSelect(null)}
      >
        {visibleEdges.map((edge) => {
          const a = positions.get(edge.sourceId)
          const b = positions.get(edge.targetId)
          if (!a || !b) {
            return null
          }
          return (
            <line
              key={edge.id}
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke="currentColor"
              strokeOpacity={0.2 + edge.weight * 0.5}
              strokeWidth={0.6 + edge.weight * 1.8}
            />
          )
        })}
        {visible.map((node) => {
          const point = positions.get(node.id)
          if (!point) {
            return null
          }
          const selected = node.id === selectedId
          const radius = 5 + node.importance * 3
          const showLabel = selected || (degree.get(node.id) ?? 0) > 0 || visible.length <= 20
          return (
            <g
              key={node.id}
              className={clsx(
                styles.graphNode,
                highlight && !highlight.has(node.id) && styles.graphNodeDim
              )}
              onClick={(event) => {
                event.stopPropagation()
                onSelect(selected ? null : node.id)
              }}
            >
              <circle
                cx={point.x}
                cy={point.y}
                r={selected ? radius + 3 : radius}
                className={selected ? styles.graphNodeSelected : styles.graphNodeCircle}
              />
              {showLabel ? (
                <text
                  x={point.x}
                  y={point.y - radius - 4}
                  textAnchor="middle"
                  className={styles.graphLabel}
                >
                  {node.title.length > 12 ? `${node.title.slice(0, 12)}…` : node.title}
                </text>
              ) : null}
            </g>
          )
        })}
      </svg>
      {nodes.length > visible.length ? (
        <div className={styles.hint}>
          {t('memoryGraphShowing', { shown: visible.length, total: nodes.length })}
        </div>
      ) : null}
    </div>
  )
}

/** 记忆设置：长期记忆列表 + 网状记忆库（节点 / 连边 / 检索权重 / 搜索调试） */
export const MemorySettings = () => {
  const t = useTranslate()
  const settings = useSettings()
  // 跨对话记忆：会话列表供互通多选，sessionFilter 支持按标题筛选
  const sessions = useChatStore((state) => state.sessions)
  const [sessionFilter, setSessionFilter] = useState('')
  const validLinkedCount = useMemo(() => {
    const activeIds = new Set(sessions.map((session) => session.id))
    return settings.crossChatMemorySessionIds.filter((id) => activeIds.has(id)).length
  }, [sessions, settings.crossChatMemorySessionIds])
  const items = useSavedMemories((state) => state.items)
  const nodes = useMemoryBank((state) => state.nodes)
  const edges = useMemoryBank((state) => state.edges)
  // 本地 RAG（2.7.67 需求2）：索引状态 + WebGPU 语义端可用性（同步探测 navigator.gpu）
  const ragState = useRag()
  const gpuPossible = semanticPossible()
  useEffect(() => {
    void ragRefreshStats()
  }, [])

  const [newText, setNewText] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editDraft, setEditDraft] = useState('')
  const [nodeTitle, setNodeTitle] = useState('')
  const [nodeContent, setNodeContent] = useState('')
  const [nodeTags, setNodeTags] = useState('')
  const [query, setQuery] = useState('')
  const [debug, setDebug] = useState<MemorySearchDebug | null>(null)
  const [selectedNode, setSelectedNode] = useState<string | null>(null)
  /** 记忆节点列表的筛选：正文 / 标题 / 标签关键字 + 多选标签 */
  const [nodeFilter, setNodeFilter] = useState('')
  const [tagFilter, setTagFilter] = useState<string[]>([])
  /** 就地编辑中的节点与草稿 */
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null)
  const [nodeDraft, setNodeDraft] = useState({ title: '', content: '', tags: '' })
  const [pendingArchive, setPendingArchive] = useState<MemoryArchive | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const bankUsage = memoryBankStats(settings.memoryBankDimension)
  const selected = nodes.find((node) => node.id === selectedNode) ?? null

  const config = useMemo(
    () => ({
      dimension: settings.memoryBankDimension,
      limit: settings.memoryBankLimit,
      threshold: settings.memoryBankThreshold,
      keywordWeight: settings.memoryBankKeywordWeight,
      tagWeight: settings.memoryBankTagWeight,
      vectorWeight: settings.memoryBankVectorWeight,
      edgeWeight: settings.memoryBankEdgeWeight,
      tagExpansion: settings.memoryBankTagExpansion,
    }),
    [
      settings.memoryBankDimension,
      settings.memoryBankLimit,
      settings.memoryBankThreshold,
      settings.memoryBankKeywordWeight,
      settings.memoryBankTagWeight,
      settings.memoryBankVectorWeight,
      settings.memoryBankEdgeWeight,
      settings.memoryBankTagExpansion,
    ]
  )

  /** 节点上出现过的标签：归一化后合并，按出现次数排序，用于筛选按钮 */
  const tagIndex = useMemo(() => {
    const counts = new Map<string, { label: string; count: number }>()
    for (const node of nodes) {
      for (const tag of node.tags) {
        const key = normalizeTag(tag)
        if (!key) {
          continue
        }
        const entry = counts.get(key)
        if (entry) {
          entry.count += 1
        } else {
          counts.set(key, { label: tag.trim(), count: 1 })
        }
      }
    }
    return [...counts.entries()]
      .map(([key, { label, count }]) => ({ key, label, count }))
      .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))
  }, [nodes])

  const filterActive = nodeFilter.trim() !== '' || tagFilter.length > 0

  /** 关键字匹配标题、正文与标签；标签筛选是「全部命中」的与关系 */
  const filteredNodes = useMemo(() => {
    const keyword = nodeFilter.trim().normalize('NFKC').toLowerCase()
    const wantTags = tagFilter.map(normalizeTag)
    return nodes.filter((node) => {
      if (wantTags.length > 0) {
        const own = node.tags.map(normalizeTag)
        if (!wantTags.every((tag) => own.includes(tag))) {
          return false
        }
      }
      if (keyword === '') {
        return true
      }
      return [node.title, node.content, ...node.tags].some((value) =>
        value.normalize('NFKC').toLowerCase().includes(keyword)
      )
    })
  }, [nodes, nodeFilter, tagFilter])

  const toggleTagFilter = (key: string) => {
    setTagFilter((current) =>
      current.includes(key) ? current.filter((tag) => tag !== key) : [...current, key]
    )
  }

  const startNodeEdit = (node: MemoryNode) => {
    setEditingNodeId(node.id)
    setNodeDraft({ title: node.title, content: node.content, tags: node.tags.join(', ') })
  }

  const saveNodeEdit = (id: string) => {
    const content = nodeDraft.content.trim()
    if (!content) {
      showToast({ key: 'memoryNodeEditEmpty' })
      return
    }
    updateMemoryNode(
      id,
      {
        title: nodeDraft.title.trim() || content.slice(0, 40),
        content,
        tags: nodeDraft.tags
          .split(/[,，\n]/)
          .map((tag) => tag.trim())
          .filter(Boolean)
          .slice(0, 8),
      },
      settings.memoryBankTagExpansion
    )
    setEditingNodeId(null)
    showToast({ key: 'memoryNodeEditSaved' })
  }

  const handleAdd = () => {
    if (addSavedMemory(newText)) {
      setNewText('')
    }
  }

  const handleAddNode = () => {
    if (
      addMemoryNode(
        {
          title: nodeTitle,
          content: nodeContent,
          tags: nodeTags.split(/[,，]/),
        },
        settings.memoryBankDimension,
        settings.memoryBankTagExpansion
      )
    ) {
      setNodeTitle('')
      setNodeContent('')
      setNodeTags('')
    }
  }

  const runSearch = () => {
    setDebug(searchMemoryBank(query, config))
  }

  const exportMemories = () => {
    const archive = buildMemoryArchive()
    const blob = new Blob([JSON.stringify(archive, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `memory-archive-${Date.now()}.json`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }

  const importMemories = async (file: File) => {
    try {
      const parsed: unknown = JSON.parse(await file.text())
      const archive = parseMemoryArchive(parsed)
      if (!archive) {
        showToast({ key: 'memoryImportInvalid' })
        return
      }
      setPendingArchive(archive)
    } catch {
      showToast({ key: 'memoryImportInvalid' })
    }
  }

  return (
    <div className={styles.memory}>
      <div className={styles.groupTitle}>{t('memorySavedSection')}</div>

      <div className={styles.toggleRow}>
        <div className={styles.text}>
          <div className={styles.label}>{t('memorySavedEnabledLabel')}</div>
          <div className={styles.desc}>{t('memorySavedEnabledDesc')}</div>
        </div>
        <Switch
          checked={settings.savedMemoryEnabled}
          onChange={setSavedMemoryEnabled}
          label={t('memorySavedEnabledLabel')}
        />
      </div>

      <div className={styles.toggleRow}>
        <div className={styles.text}>
          <div className={styles.label}>{t('memoryAutoExtractLabel')}</div>
          <div className={styles.desc}>{t('memoryAutoExtractDesc')}</div>
        </div>
        <Switch
          checked={settings.autoExtractMemory}
          onChange={setAutoExtractMemory}
          label={t('memoryAutoExtractLabel')}
        />
      </div>

      <div className={styles.toggleRow}>
        <div className={styles.text}>
          <div className={styles.label}>{t('memoryUpdateNoticeLabel')}</div>
          <div className={styles.desc}>{t('memoryUpdateNoticeDesc')}</div>
        </div>
        <Switch
          checked={settings.memoryUpdateNotice}
          onChange={setMemoryUpdateNotice}
          label={t('memoryUpdateNoticeLabel')}
        />
      </div>

      <div className={styles.toggleRow}>
        <div className={styles.text}>
          <div className={styles.label}>{t('memoryExtractEngineLabel')}</div>
          <div className={styles.desc}>
            {settings.memoryExtractEngine === 'local' &&
            !isLocalModel(settings.model) &&
            !lastLocalModelSelection()
              ? t('memoryExtractLocalMissing')
              : t('memoryExtractEngineDesc')}
          </div>
        </div>
        <Select
          value={settings.memoryExtractEngine}
          ariaLabel={t('memoryExtractEngineLabel')}
          options={[
            { value: 'auto', label: t('memoryExtractAuto') },
            { value: 'flash', label: t('memoryExtractFlash') },
            { value: 'local', label: t('memoryExtractLocal') },
          ]}
          onChange={(value) => setMemoryExtractEngine(value as 'auto' | 'flash' | 'local')}
        />
      </div>

      <div className={styles.addRow}>
        <input
          className={styles.input}
          value={newText}
          placeholder={t('memoryAddPlaceholder')}
          onChange={(event) => setNewText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault()
              handleAdd()
            }
          }}
        />
        <Button size="m" disabled={!newText.trim()} onClick={handleAdd}>
          {t('memoryAddButton')}
        </Button>
      </div>

      {items.length > 0 ? (
        <div className={styles.list}>
          {items.map((item) => {
            const editing = editingId === item.id
            return (
              <div
                key={item.id}
                className={clsx(styles.item, !item.enabled && styles.itemDisabled)}
              >
                {editing ? (
                  <div className={styles.editBox}>
                    <textarea
                      className={styles.textarea}
                      autoFocus
                      value={editDraft}
                      onChange={(event) => setEditDraft(event.target.value)}
                    />
                    <div className={styles.editActions}>
                      <Button size="s" variant="outlined" onClick={() => setEditingId(null)}>
                        {t('cancel')}
                      </Button>
                      <Button
                        size="s"
                        disabled={!editDraft.trim()}
                        onClick={() => {
                          if (updateSavedMemory(item.id, editDraft)) {
                            setEditingId(null)
                          }
                        }}
                      >
                        {t('save')}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className={styles.itemContent}>{item.content}</div>
                    <div className={styles.actions}>
                      <Switch
                        checked={item.enabled}
                        onChange={() => toggleSavedMemory(item.id)}
                        label={item.content}
                      />
                      <IconButton
                        size="xs"
                        icon={<IconEditOutline16 />}
                        tooltip={t('memoryEditTooltip')}
                        onClick={() => {
                          setEditingId(item.id)
                          setEditDraft(item.content)
                        }}
                      />
                      <IconButton
                        size="xs"
                        icon={<IconTrashOutline16 />}
                        tooltip={t('memoryDeleteTooltip')}
                        onClick={() => deleteSavedMemory(item.id)}
                      />
                    </div>
                  </>
                )}
              </div>
            )
          })}
        </div>
      ) : (
        <div className={styles.empty}>{t('memoryEmpty')}</div>
      )}

      {items.length > 0 ? (
        <div className={styles.clearRow}>
          <Button variant="dangerOutlined" size="s" onClick={clearSavedMemories}>
            {t('memoryClearAll')}
          </Button>
        </div>
      ) : null}

      <div className={styles.groupTitle}>{t('crossChatSectionTitle')}</div>

      <div className={styles.toggleRow}>
        <div className={styles.text}>
          <div className={styles.label}>{t('crossChatMemoryLabel')}</div>
          <div className={styles.desc}>{t('crossChatMemoryDesc')}</div>
        </div>
        <Switch
          checked={settings.crossChatMemory}
          onChange={setCrossChatMemory}
          label={t('crossChatMemoryLabel')}
        />
      </div>

      {settings.crossChatMemory ? (
        <>
          <div className={styles.toggleRow}>
            <div className={styles.text}>
              <div className={styles.label}>{t('crossChatScopeLabel')}</div>
              <div className={styles.desc}>{t('crossChatScopeDesc')}</div>
            </div>
            <div className={styles.scopePills}>
              <button
                type="button"
                className={clsx(
                  styles.scopePill,
                  settings.crossChatMemoryScope === 'all' && styles.scopePillActive
                )}
                onClick={() => setCrossChatMemoryScope('all')}
              >
                {t('crossChatScopeAll')}
              </button>
              <button
                type="button"
                className={clsx(
                  styles.scopePill,
                  settings.crossChatMemoryScope === 'selected' && styles.scopePillActive
                )}
                onClick={() => setCrossChatMemoryScope('selected')}
              >
                {t('crossChatScopeSelected')}
              </button>
            </div>
          </div>

          {settings.crossChatMemoryScope === 'all' ? (
            <div className={styles.toggleRow}>
              <div className={styles.text}>
                <div className={styles.label}>{t('crossChatLimitLabel')}</div>
                <div className={styles.desc}>{t('crossChatLimitDesc')}</div>
              </div>
              <ParamControl
                label={t('crossChatLimitLabel')}
                value={settings.crossChatMemoryLimit}
                min={1}
                max={10}
                step={1}
                onChange={(value) => setCrossChatMemoryLimit(value ?? 4)}
              />
            </div>
          ) : (
            <div className={styles.linkedBlock}>
              <div className={styles.linkedHeader}>
                <span className={styles.desc}>
                  {t('crossChatLinkedTitle', { count: validLinkedCount })}
                </span>
                {validLinkedCount > 0 ? (
                  <Button
                    variant="outlined"
                    size="s"
                    onClick={() => setCrossChatMemorySessionIds([])}
                  >
                    {t('crossChatLinkedClear')}
                  </Button>
                ) : null}
              </div>
              <input
                type="text"
                className={styles.linkedFilter}
                placeholder={t('crossChatLinkedFilterPlaceholder')}
                value={sessionFilter}
                onChange={(event) => setSessionFilter(event.target.value)}
              />
              {sessions.length === 0 ? (
                <div className={styles.linkedEmpty}>{t('crossChatLinkedEmpty')}</div>
              ) : validLinkedCount === 0 ? (
                <div className={styles.linkedNotice}>{t('crossChatLinkedNone')}</div>
              ) : null}
              <div className={styles.linkedList}>
                {sessions
                  .filter((session) => {
                    const q = sessionFilter.trim().toLowerCase()
                    return !q || (session.title || t('untitledChat')).toLowerCase().includes(q)
                  })
                  .map((session) => {
                    const checked = settings.crossChatMemorySessionIds.includes(session.id)
                    return (
                      <label
                        key={session.id}
                        className={clsx(styles.linkedItem, checked && styles.linkedItemChecked)}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleCrossChatMemorySession(session.id)}
                        />
                        <span className={styles.linkedTitle}>
                          {session.title || t('untitledChat')}
                        </span>
                        <span className={styles.linkedDate}>{formatDate(session.updatedAt)}</span>
                      </label>
                    )
                  })}
              </div>
            </div>
          )}
        </>
      ) : null}

      <div className={styles.groupTitle}>{t('memoryBankSection')}</div>

      <div className={styles.archiveRow}>
        <Button variant="outlined" size="s" onClick={exportMemories}>
          {t('memoryExport')}
        </Button>
        <Button variant="outlined" size="s" onClick={() => fileRef.current?.click()}>
          {t('memoryImport')}
        </Button>
        <input
          ref={fileRef}
          className={styles.hiddenInput}
          type="file"
          accept=".json,application/json"
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) {
              void importMemories(file)
            }
          }}
        />
        <span className={styles.hint}>{t('memoryArchiveHint')}</span>
      </div>

      <div className={styles.toggleRow}>
        <div className={styles.text}>
          <div className={styles.label}>{t('memoryBankEnabledLabel')}</div>
          <div className={styles.desc}>{t('memoryBankEnabledDesc')}</div>
        </div>
        <Switch
          checked={settings.memoryBankEnabled}
          onChange={setMemoryBankEnabled}
          label={t('memoryBankEnabledLabel')}
        />
      </div>

      <div className={styles.toggleRow}>
        <div className={styles.text}>
          <div className={styles.label}>{t('memoryBankTagExpansionLabel')}</div>
          <div className={styles.desc}>{t('memoryBankTagExpansionDesc')}</div>
        </div>
        <Switch
          checked={settings.memoryBankTagExpansion}
          onChange={(enabled) => {
            setMemoryBankTagExpansion(enabled)
            // 打开时给已有节点补标签边，关闭时清掉，关系图与检索行为保持一致
            if (enabled) {
              linkMemoryBankByTags()
            } else {
              unlinkMemoryBankByTags()
            }
          }}
          label={t('memoryBankTagExpansionLabel')}
        />
      </div>

      <div className={styles.fieldGrid}>
        <div className={styles.field}>
          <div className={styles.label}>{t('memoryBankDimensionLabel')}</div>
          <Select
            ariaLabel={t('memoryBankDimensionLabel')}
            value={String(settings.memoryBankDimension)}
            options={DIMENSIONS.map((value) => ({ value: String(value), label: String(value) }))}
            onChange={(value) => setMemoryBankDimension(Number(value))}
          />
          <div className={styles.hint}>{t('memoryBankDimensionDesc')}</div>
          <div className={styles.dimensionUsage}>
            {t('memoryDimensionUsage', {
              dimension: bankUsage.dimension,
              count: bankUsage.nodes,
              size: formatBytes(bankUsage.vectorBytes),
            })}
          </div>
          <div className={styles.hint}>{t('memoryDimensionHint')}</div>
        </div>
        <div className={styles.field}>
          <div className={styles.label}>{t('memoryBankLimitLabel')}</div>
          <ParamControl
            label={t('memoryBankLimitLabel')}
            value={settings.memoryBankLimit}
            min={1}
            max={12}
            step={1}
            onChange={(value) => setMemoryBankLimit(value ?? 4)}
          />
        </div>
      </div>

      <div className={styles.fieldGrid}>
        <div className={styles.field}>
          <div className={styles.label}>{t('memoryBankThresholdLabel')}</div>
          <ParamControl
            label={t('memoryBankThresholdLabel')}
            value={settings.memoryBankThreshold}
            min={0}
            max={1}
            step={0.05}
            onChange={(value) => setMemoryBankThreshold(value ?? 0.15)}
          />
        </div>
      </div>

      <div className={styles.label}>{t('memoryBankWeightsLabel')}</div>
      <div className={styles.weights}>
        <div className={styles.weightItem}>
          <span className={styles.weightLabel}>{t('memoryBankKeywordWeight')}</span>
          <ParamControl
            label={t('memoryBankKeywordWeight')}
            value={settings.memoryBankKeywordWeight}
            min={0}
            max={5}
            step={0.1}
            onChange={(value) => setMemoryBankWeight('keyword', value ?? 1)}
          />
        </div>
        <div className={styles.weightItem}>
          <span className={styles.weightLabel}>{t('memoryBankTagWeight')}</span>
          <ParamControl
            label={t('memoryBankTagWeight')}
            value={settings.memoryBankTagWeight}
            min={0}
            max={5}
            step={0.1}
            onChange={(value) => setMemoryBankWeight('tag', value ?? 0.5)}
          />
        </div>
        <div className={styles.weightItem}>
          <span className={styles.weightLabel}>{t('memoryBankVectorWeight')}</span>
          <ParamControl
            label={t('memoryBankVectorWeight')}
            value={settings.memoryBankVectorWeight}
            min={0}
            max={5}
            step={0.1}
            onChange={(value) => setMemoryBankWeight('vector', value ?? 0.8)}
          />
        </div>
        <div className={styles.weightItem}>
          <span className={styles.weightLabel}>{t('memoryBankEdgeWeight')}</span>
          <ParamControl
            label={t('memoryBankEdgeWeight')}
            value={settings.memoryBankEdgeWeight}
            min={0}
            max={5}
            step={0.1}
            onChange={(value) => setMemoryBankWeight('edge', value ?? 0.4)}
          />
        </div>
      </div>

      <div className={styles.addCard}>
        <input
          className={styles.input}
          value={nodeTitle}
          placeholder={t('memoryBankAddTitle')}
          onChange={(event) => setNodeTitle(event.target.value)}
        />
        <textarea
          className={styles.textarea}
          rows={3}
          value={nodeContent}
          placeholder={t('memoryBankAddContent')}
          onChange={(event) => setNodeContent(event.target.value)}
        />
        <div className={styles.addRow}>
          <input
            className={styles.input}
            value={nodeTags}
            placeholder={t('memoryBankAddTags')}
            onChange={(event) => setNodeTags(event.target.value)}
          />
          <Button size="m" disabled={!nodeContent.trim()} onClick={handleAddNode}>
            {t('memoryBankAddButton')}
          </Button>
        </div>
      </div>

      <div className={styles.meta}>
        {t('memoryBankNodes')}: {nodes.length} · {t('memoryBankEdges')}: {edges.length}
      </div>

      <div className={styles.groupTitle}>{t('ragSectionTitle')}</div>
      <div className={styles.toggleRow}>
        <div className={styles.text}>
          <div className={styles.label}>{t('ragEnabledLabel')}</div>
          <div className={styles.desc}>{t('ragEnabledDesc')}</div>
        </div>
        <Switch
          checked={settings.ragEnabled}
          onChange={setRagEnabled}
          label={t('ragEnabledLabel')}
        />
      </div>
      <div className={styles.toggleRow}>
        <div className={styles.text}>
          <div className={styles.label}>{t('ragSemanticLabel')}</div>
          <div className={styles.desc}>
            {t('ragSemanticDesc')}
            {!gpuPossible ? ` ${t('ragSemanticUnavailable')}` : ''}
          </div>
        </div>
        <Switch
          checked={settings.ragSemantic}
          onChange={(enabled) => {
            setRagSemantic(enabled)
            if (!enabled) {
              // 关掉语义端顺手卸载模型，把显存还给聊天引擎
              disposeEmbedEngine()
            } else {
              resetEmbedFailure()
            }
          }}
          label={t('ragSemanticLabel')}
        />
      </div>
      <div className={styles.toggleRow}>
        <div className={styles.text}>
          <div className={styles.label}>{t('ragIndexChatsLabel')}</div>
          <div className={styles.desc}>{t('ragIndexChatsDesc')}</div>
        </div>
        <Switch
          checked={settings.ragIndexChats}
          onChange={setRagIndexChats}
          label={t('ragIndexChatsLabel')}
        />
      </div>
      <div className={styles.fieldGrid}>
        <div className={styles.field}>
          <div className={styles.label}>{t('ragTopKLabel')}</div>
          <input
            className={styles.input}
            type="number"
            min={1}
            max={20}
            value={settings.ragTopK}
            onChange={(event) => setRagTopK(Number(event.target.value))}
          />
        </div>
      </div>
      <div className={styles.addRow}>
        <Button
          size="m"
          variant="primary"
          disabled={ragState.building}
          onClick={() => {
            void buildIndex((done, total) =>
              useRag.setState({
                progress: total > 0 ? done / total : 0,
                progressText: `${done}/${total}`,
              })
            )
          }}
        >
          {ragState.building
            ? t('ragBuilding', {
                percent: Math.round(ragState.progress * 100),
                detail: ragState.progressText,
              })
            : t('ragBuildButton')}
        </Button>
        <Button
          size="m"
          variant="outlined"
          disabled={ragState.building || ragState.chunkCount === 0}
          onClick={() => {
            void clearRagIndex()
            showToast({ key: 'ragCleared' })
          }}
        >
          {t('ragClearButton')}
        </Button>
      </div>
      <div className={styles.meta}>
        {t('ragStatusChunks')}: {ragState.chunkCount}
        {' · '}
        {t('ragStatusWebgpu')}: {ragState.byBackend.webgpu}
        {' · '}
        {t('ragStatusHash')}: {ragState.byBackend.hash}
        {' · '}
        {t('ragStatusDocs')}: {ragState.workspaceDocs + ragState.chatDocs}
        {' · '}
        {ragState.lastBuildAt === 0
          ? t('ragNeverBuilt')
          : t('ragLastBuild', { time: new Date(ragState.lastBuildAt).toLocaleString() })}
      </div>
      {ragState.lastError !== '' ? (
        <div className={styles.hint}>{t('ragError')}: {ragState.lastError}</div>
      ) : null}
      {/* 语义检索 + 索引浏览器 + 命中回写记忆（2.7.67 RAG×记忆耦合） */}
      {settings.ragEnabled ? <RagExplorer /> : null}

      <div className={styles.groupTitle}>{t('memoryGraphTitle')}</div>
      {nodes.length > 0 ? (
        <>
          <MemoryGraph
            nodes={nodes}
            edges={edges}
            selectedId={selectedNode}
            highlight={filterActive ? new Set(filteredNodes.map((node) => node.id)) : null}
            onSelect={setSelectedNode}
          />
          {selected ? (
            <div className={styles.selectedNode}>
              <div className={styles.nodeHead}>
                <span className={styles.nodeTitle}>{selected.title}</span>
              </div>
              <div className={styles.itemContent}>{selected.content}</div>
              {selected.tags.length > 0 ? (
                <div className={styles.chips}>
                  {selected.tags.map((tag) => (
                    <span key={tag} className={styles.chip}>
                      {tag}
                    </span>
                  ))}
                </div>
              ) : null}
            </div>
          ) : (
            <div className={styles.hint}>{t('memoryGraphHint')}</div>
          )}
        </>
      ) : (
        <div className={styles.empty}>{t('memoryBankEmpty')}</div>
      )}

      {nodes.length > 0 ? (
        <div className={styles.nodeFilter}>
          <div className={styles.filterInput}>
            <span className={styles.filterIcon} aria-hidden>
              <IconSearchOutline16 />
            </span>
            <input
              className={clsx(styles.input, styles.filterInputField)}
              value={nodeFilter}
              placeholder={t('memoryNodeFilterPlaceholder')}
              aria-label={t('memoryNodeFilterPlaceholder')}
              onChange={(event) => setNodeFilter(event.target.value)}
            />
            {nodeFilter ? (
              <button
                type="button"
                className={styles.filterClear}
                aria-label={t('memoryNodeFilterClear')}
                onClick={() => setNodeFilter('')}
              >
                <IconCloseOutline16 />
              </button>
            ) : null}
          </div>
          {tagIndex.length > 0 ? (
            <div className={styles.tagChips}>
              {tagIndex.map((tag) => (
                <button
                  key={tag.key}
                  type="button"
                  className={styles.tagButton}
                  data-active={tagFilter.includes(tag.key) || undefined}
                  aria-pressed={tagFilter.includes(tag.key)}
                  onClick={() => toggleTagFilter(tag.key)}
                >
                  {tag.label}
                  <span className={styles.tagCount}>{tag.count}</span>
                </button>
              ))}
              {tagFilter.length > 0 ? (
                <button
                  type="button"
                  className={styles.tagReset}
                  onClick={() => setTagFilter([])}
                >
                  {t('memoryNodeFilterClear')}
                </button>
              ) : null}
            </div>
          ) : null}
          <div className={styles.meta}>
            {t('memoryNodeFilterCount', {
              shown: filteredNodes.length,
              total: nodes.length,
            })}
          </div>
        </div>
      ) : null}

      {nodes.length > 0 && filteredNodes.length === 0 ? (
        <div className={styles.empty}>{t('memoryNodeFilterEmpty')}</div>
      ) : null}

      {filteredNodes.length > 0 ? (
        <div className={clsx(styles.list, styles.nodeList)}>
          {filteredNodes.map((node) => {
            if (editingNodeId === node.id) {
              return (
                <div key={node.id} className={styles.node} data-editing="true">
                  <div className={styles.nodeHead}>
                    <span className={styles.nodeTitle}>{t('memoryNodeEditTitle')}</span>
                  </div>
                  <input
                    className={styles.input}
                    value={nodeDraft.title}
                    placeholder={t('memoryNodeEditTitlePlaceholder')}
                    aria-label={t('memoryNodeEditTitle')}
                    onChange={(event) =>
                      setNodeDraft((draft) => ({ ...draft, title: event.target.value }))
                    }
                  />
                  <textarea
                    className={styles.textarea}
                    rows={4}
                    autoFocus
                    value={nodeDraft.content}
                    aria-label={t('memoryNodeEditContent')}
                    onChange={(event) =>
                      setNodeDraft((draft) => ({ ...draft, content: event.target.value }))
                    }
                  />
                  <input
                    className={styles.input}
                    value={nodeDraft.tags}
                    placeholder={t('memoryNodeEditTagsPlaceholder')}
                    aria-label={t('memoryNodeEditTagsAria')}
                    onChange={(event) =>
                      setNodeDraft((draft) => ({ ...draft, tags: event.target.value }))
                    }
                  />
                  <div className={styles.editActions}>
                    <Button size="s" variant="outlined" onClick={() => setEditingNodeId(null)}>
                      {t('cancel')}
                    </Button>
                    <Button
                      size="s"
                      disabled={!nodeDraft.content.trim()}
                      onClick={() => saveNodeEdit(node.id)}
                    >
                      {t('save')}
                    </Button>
                  </div>
                </div>
              )
            }
            const nodeEdges = edges.filter(
              (edge) => edge.sourceId === node.id || edge.targetId === node.id
            )
            const degree = nodeEdges.length
            const neighbors = nodeEdges.slice(0, 3).flatMap((edge) => {
              const otherId = edge.sourceId === node.id ? edge.targetId : edge.sourceId
              const other = nodes.find((item) => item.id === otherId)
              return other ? [{ id: other.id, title: other.title, weight: edge.weight }] : []
            })
            return (
              <div key={node.id} className={styles.node}>
                <div className={styles.nodeHead}>
                  <span className={styles.nodeTitle}>{node.title}</span>
                  <span className={styles.meta}>
                    {t('memoryBankEdges')}: {degree}
                  </span>
                  <IconButton
                    size="xs"
                    icon={<IconEditOutline16 />}
                    tooltip={t('memoryNodeEditTooltip')}
                    onClick={() => startNodeEdit(node)}
                  />
                  <IconButton
                    size="xs"
                    icon={<IconTrashOutline16 />}
                    tooltip={t('memoryDeleteTooltip')}
                    onClick={() => deleteMemoryNode(node.id)}
                  />
                </div>
                <div className={styles.nodeContent}>{node.content}</div>
                {node.tags.length > 0 ? (
                  <div className={styles.chips}>
                    {node.tags.map((tag) => (
                      <span key={tag} className={styles.chip}>
                        {tag}
                      </span>
                    ))}
                  </div>
                ) : null}
                {neighbors.length > 0 ? (
                  <div className={styles.links}>
                    {neighbors.map((neighbor) => (
                      <span key={neighbor.id} className={styles.link}>
                        ↔ {neighbor.title} · {neighbor.weight.toFixed(2)}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            )
          })}
        </div>
      ) : null}

      {nodes.length > 0 ? (
        <div className={styles.clearRow}>
          <Button variant="dangerOutlined" size="s" onClick={clearMemoryBank}>
            {t('memoryBankClear')}
          </Button>
        </div>
      ) : null}

      <div className={styles.groupTitle}>{t('memorySearchTitle')}</div>
      <div className={styles.addRow}>
        <input
          className={styles.input}
          value={query}
          placeholder={t('memorySearchPlaceholder')}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault()
              runSearch()
            }
          }}
        />
        <Button size="m" disabled={!query.trim()} onClick={runSearch}>
          {t('memorySearchButton')}
        </Button>
      </div>

      {debug ? (
        <div className={styles.debug}>
          <div className={styles.meta}>
            {t('memoryDebugScope', { nodes: debug.nodes, edges: debug.edges })}
          </div>
          <div className={styles.meta}>
            {t('memoryDebugMatches', {
              keyword: debug.keywordMatches,
              tag: debug.tagMatches,
              vector: debug.vectorMatches,
              edges: debug.edgesTraversed,
            })}
          </div>
          <div className={styles.meta}>
            {t('memoryDebugVectorInfo', {
              dimension: debug.config.dimension,
              tokens: debug.tokens.length,
              top: debug.candidates[0]?.total.toFixed(2) ?? '0.00',
            })}
            {debug.config.tagExpansion
              ? ` · ${t('memoryDebugTagExpanded', { count: debug.tagExpanded })}`
              : ''}
          </div>
          {debug.candidates.length === 0 ? (
            <div className={styles.empty}>{t('memoryDebugEmpty')}</div>
          ) : (
            <div className={styles.debugTable}>
              <table>
                <thead>
                  <tr>
                    <th>{t('memoryDebugTitle')}</th>
                    <th>{t('memoryDebugKeyword')}</th>
                    <th>{t('memoryDebugTag')}</th>
                    <th>{t('memoryDebugVector')}</th>
                    <th>{t('memoryDebugEdge')}</th>
                    <th>{t('memoryDebugTotal')}</th>
                    <th>{t('memoryDebugPassed')}</th>
                  </tr>
                </thead>
                <tbody>
                  {debug.candidates.slice(0, 12).map((candidate) => (
                    <tr key={candidate.nodeId}>
                      <td className={styles.debugTitle}>{candidate.title}</td>
                      <td>{score(candidate.keyword)}</td>
                      <td>{score(candidate.tag)}</td>
                      <td>{score(candidate.vector)}</td>
                      <td>{score(candidate.edge)}</td>
                      <td>{score(candidate.total)}</td>
                      <td>{candidate.passed ? '✓' : '·'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}

      {pendingArchive ? (
        <Modal
          title={t('memoryImportConfirmTitle')}
          closable
          onClose={() => setPendingArchive(null)}
          footer={
            <div className={styles.importActions}>
              <Button variant="outlined" size="m" onClick={() => setPendingArchive(null)}>
                {t('cancel')}
              </Button>
              <Button
                variant="outlined"
                size="m"
                onClick={() => {
                  applyMemoryArchive(pendingArchive, 'merge' satisfies ImportMode)
                  // 导入的归档可能没有标签边：开关打开时按标签补一次，关系图与检索保持一致
                  if (settings.memoryBankTagExpansion) {
                    linkMemoryBankByTags()
                  }
                  setPendingArchive(null)
                  showToast({ key: 'memoryImported' })
                }}
              >
                {t('memoryImportMerge')}
              </Button>
              <Button
                variant="danger"
                size="m"
                onClick={() => {
                  applyMemoryArchive(pendingArchive, 'replace' satisfies ImportMode)
                  if (settings.memoryBankTagExpansion) {
                    linkMemoryBankByTags()
                  }
                  setPendingArchive(null)
                  showToast({ key: 'memoryImported' })
                }}
              >
                {t('memoryImportReplace')}
              </Button>
            </div>
          }
        >
          {t('memoryImportConfirmDesc', {
            saved: pendingArchive.savedMemories.length,
            nodes: pendingArchive.nodes.length,
            edges: pendingArchive.edges.length,
          })}
        </Modal>
      ) : null}
    </div>
  )
}
