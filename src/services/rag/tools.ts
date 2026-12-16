import type { AgentTool } from '../agent/tools.js'
import { fail, ok, str } from '../agent/tools.js'
import { RAG_LIMITS, searchRag, useRag } from './index.js'
import { useSettings } from '../settings.js'

/**
 * RAG 的 agent 工具（2.7.67 需求2）：模型主动检索「我的工作区」与「之前的对话」。
 *
 * 一个工具两个 scope 就够——list/recall 拆开会诱导模型连环调用浪费轮次。
 * 索引空时首查自动触发构建（进度写进工具卡），之后靠 dirty 标记增量；
 * 语义端不可用时结果行标注（哈希），让模型与用户都知道匹配强度是词法级。
 */

const semanticSearchTool: AgentTool = {
  id: 'semantic_search',
  label: '语义检索',
  labelEn: 'Semantic search',
  summary: '按语义检索本地工作区文件与历史聊天记录。',
  summaryEn: 'Search local workspace files and past chats by meaning.',
  description:
    '在本地语义索引里检索内容，不经过任何远端服务。scope=workspace 检索虚拟工作区文件，' +
    'scope=chat 检索历史聊天记录（含本会话之外的所有会话），scope=memory 检索长期记忆与网状记忆节点，' +
    'scope=all 三者都查。' +
    '当需要「之前聊过什么」「工作区里哪个文件提到 X」时调用它，而不是盲目猜测或让用户复述。' +
    '首次调用会自动建立索引，可能稍慢；结果为本地向量匹配的片段。',
  inputSchema: {
    type: 'object',
    properties: {
      query: { type: 'string', description: '检索内容，自然语言或关键词皆可' },
      scope: {
        type: 'string',
        enum: ['all', 'workspace', 'chat', 'memory'],
        description: '检索范围，默认 all；memory = 长期记忆与网状记忆节点',
      },
      top_k: { type: 'number', description: '返回条数，默认取设置值，上限 20' },
    },
    required: ['query'],
    additionalProperties: false,
  },
  risk: 'safe',
  run: async (input, context) => {
    if (!useSettings.getState().ragEnabled) {
      return fail('本地语义检索（RAG）已在设置中关闭，无法执行。')
    }
    const query = str(input, 'query')
    if (query.trim() === '') {
      return fail('query 不能为空。')
    }
    const scopeRaw = str(input, 'scope', 'all')
    const scope =
      scopeRaw === 'workspace' || scopeRaw === 'chat' || scopeRaw === 'memory' ? scopeRaw : 'all'
    const topK = Math.min(20, Math.max(1, (input.top_k as number) || useSettings.getState().ragTopK))
    const progress = (done: number, total: number) => {
      if (total > 0) {
        context.progress(`建立/更新本地索引 ${done}/${total}…`)
      }
    }
    try {
      // 新旧判定交给 searchRag 的签名比对：空库自动首建，过期增量，最新零成本
      const hits = await searchRag(query, { scope, topK, onProgress: progress })
      if (hits.length === 0) {
        const state = useRag.getState()
        return ok(
          state.chunkCount === 0
            ? '索引为空：工作区没有文本文件、聊天历史为空，或两者都未纳入索引（设置可调）。'
            : `索引里共 ${state.chunkCount} 个文本块，没有与「${query}」语义相近的结果。`
        )
      }
      const lines = hits.map((hit) => {
        const tag =
          hit.record.kind === 'workspace'
            ? `工作区 ${hit.record.title}`
            : hit.record.kind === 'memory'
              ? hit.record.docId.startsWith('node:')
                ? `网状节点《${hit.record.title}》`
                : `长期记忆「${hit.record.title}」`
              : `聊天《${hit.record.title}》`
        const snippet = hit.record.text.replace(/\s+/g, ' ').slice(0, RAG_LIMITS.SNIPPET)
        return `- [${tag} · 块${hit.record.chunkIndex + 1} · ${hit.record.backend} 相似度 ${hit.score.toFixed(3)}] ${snippet}`
      })
      const backends = new Set(hits.map((hit) => hit.record.backend))
      const note = backends.size === 1 && backends.has('hash') ? '（当前为哈希向量后端，匹配偏词法级）' : ''
      return ok([`语义检索「${query}」命中 ${lines.length} 条${note}：`, ...lines].join('\n'))
    } catch (error) {
      return fail(`语义检索失败：${error instanceof Error ? error.message : String(error)}`)
    }
  },
}

export const RAG_TOOLS: AgentTool[] = [semanticSearchTool]
