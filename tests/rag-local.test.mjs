// 2.7.67 需求2：本地语义记忆 + RAG——分块 / 向量 / 索引 / 检索的纯逻辑行为测试
// node 环境没有 WebGPU，embeddings 走设置关断后确定性落哈希端，正好验证整条链路。
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { test } from 'node:test'

const storage = new Map()
globalThis.localStorage = {
  getItem: (key) => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, String(value)),
  removeItem: (key) => storage.delete(key),
  key: (i) => [...storage.keys()][i] ?? null,
  get length() {
    return storage.size
  },
}
globalThis.window = globalThis
globalThis.window.location = { origin: 'https://chat-unrestricted.fur0.com', pathname: '/' }
// rag/index 耦合记忆双库后经 savedMemory 摸到 api/transport 的构建期常量（api-key-storage 同款）
globalThis.__API_ORIGIN__ = 'https://api.deepseek.com'

const src = new URL('../src/', import.meta.url)
// chat/db.ts 依赖 IndexedDB：node 里换内存替身（history-tavern-export.test.mjs 同款思路），
// 内容取 globalThis.__ragChats，用于验证聊天组索引链路
const CHAT_DB_URL = new URL('../src/services/chat/db.ts', import.meta.url).href
registerHooks({
  resolve(specifier, context, next) {
    if (
      context.parentURL?.startsWith(src.href) &&
      specifier.startsWith('.') &&
      specifier.endsWith('.js')
    ) {
      const target = new URL(specifier.replace(/\.js$/, '.ts'), context.parentURL)
      if (existsSync(target)) {
        return next(target.href, context)
      }
    }
    return next(specifier, context)
  },
  load(url, context, next) {
    if (url === CHAT_DB_URL) {
      return {
        format: 'module',
        shortCircuit: true,
        source: `
export const loadSessionSummaries = async () =>
  (globalThis.__ragChats ?? []).map((s) => ({ id: s.id, title: s.title, updatedAt: s.updatedAt, archived: s.archived }))
export const loadAllSessions = async () => globalThis.__ragChats ?? []
export const saveFiles = async () => {}
`,
      }
    }
    // assets/*.txt 原样导入（与 api-key-storage 等既有测试同款处理）
    if (url.startsWith(src.href) && url.endsWith('.txt')) {
      return {
        format: 'module',
        shortCircuit: true,
        source: `export default ${JSON.stringify(readFileSync(new URL(url), 'utf8'))}`,
      }
    }
    return next(url, context)
  },
})

const { chunkText, chatRoundText } = await import('../src/services/rag/chunk.ts')
const { hashEmbed, quantize, dequantize, cosine, topK, encodeVector, decodeVector, HASH_DIM } =
  await import('../src/services/rag/vectors.ts')
const { ragUseMemoryOnly } = await import('../src/services/rag/db.ts')
const { useSettings } = await import('../src/services/settings.ts')
const { useWorkspace } = await import('../src/services/workspace/store.ts')
const rag = await import('../src/services/rag/index.ts')

// ---------- chunk ----------

test('chunkText：空文本零块，短文本单块，首尾空白剥掉', () => {
  assert.deepEqual(chunkText(''), [])
  assert.deepEqual(chunkText('   \n\n  '), [])
  assert.deepEqual(chunkText('  你好世界  '), ['你好世界'])
})

test('chunkText：按目标大小切且相邻块保留整行重叠', () => {
  const lines = Array.from({ length: 40 }, (_, i) => `第${i + 1}行内容，长度大约十五六个字符。`)
  const chunks = chunkText(lines.join('\n'), { size: 160, overlapLines: 2 })
  assert.ok(chunks.length >= 3)
  for (const chunk of chunks) {
    assert.ok(chunk.length <= 160 * 2, '块不应远超目标大小')
  }
  // 第二块应以第一块尾部行开头（重叠存在）
  const tailOfFirst = chunks[0].split('\n').slice(-2).join('\n')
  assert.ok(chunks[1].startsWith(tailOfFirst), '相邻块应整行重叠')
})

test('chunkText：超长单行硬切不丢失内容，块数受 maxChunksPerDoc 封顶', () => {
  const monster = 'あ'.repeat(4000)
  const chunks = chunkText(monster, { size: 200 })
  assert.ok(chunks.every((chunk) => chunk.length <= 200))
  assert.equal(chunks.join(''), monster.slice(0, chunks.length * 200))
  assert.ok(chunks.length <= 60)
})

test('chatRoundText：空轮跳过，轮头语言中性', () => {
  assert.equal(chatRoundText(0, 'user', '  '), '')
  const text = chatRoundText(2, 'assistant', '你好', '会话标题')
  assert.match(text, /^会话标题 · round 3 \(assistant\):\n你好$/)
})

// ---------- vectors ----------

test('hashEmbed：确定性 + 归一化 + 相关文本更近', () => {
  const a = hashEmbed('雨巷尽头的伞匠，寡言重诺')
  const b = hashEmbed('雨巷尽头的伞匠，寡言重诺')
  assert.deepEqual(Array.from(a), Array.from(b))
  const norm = Math.sqrt(Array.from(a).reduce((s, v) => s + v * v, 0))
  assert.ok(Math.abs(norm - 1) < 1e-4)
  const related = hashEmbed('伞匠的手艺全城第一，桐油纸伞')
  const unrelated = hashEmbed('季度财务报表与营收增长曲线分析')
  assert.ok(cosine(a, related) > cosine(a, unrelated))
})

test('quantize/dequantize：int8 往返误差在量化步长内', () => {
  const v = hashEmbed('量化精度测试文本，包含中英文 mixed 内容与 12345 数字')
  const q = quantize(v)
  assert.equal(q.data.length, HASH_DIM)
  const back = dequantize(q, HASH_DIM)
  let maxErr = 0
  for (let i = 0; i < HASH_DIM; i++) {
    maxErr = Math.max(maxErr, Math.abs(back[i] - v[i]))
  }
  assert.ok(maxErr <= 1 / 127 + 1e-6, `最大误差 ${maxErr} 应 ≤ 1/127`)
})

test('base64 向量编解码往返无损', () => {
  const data = new Uint8Array([0, 1, 127, 128, 255, 42])
  assert.deepEqual(Array.from(decodeVector(encodeVector(data))), Array.from(data))
})

test('topK：按分数降序、截断 k、minScore 过滤', () => {
  const texts = [
    '秋天第一杯奶茶的配方与成本核算',
    '后端服务的灰度发布与回滚策略手册',
    '雨巷尽头的伞匠寡言重诺手艺全城第一',
    '季度财务报表分析毛利率持平营收增长',
  ]
  const items = texts.map((text, n) => ({ n, text }))
  const vec = (text) => hashEmbed(text)
  // 查询与第 3 条（下标 2）同主题，应排最前
  const query = vec('伞匠雨巷寡言重诺')
  const hits = topK(query, items, (item) => vec(item.text), 2, 0)
  assert.equal(hits.length, 2)
  assert.equal(hits[0].item.n, 2)
  assert.ok(hits[0].score >= hits[1].score)
  // 高阈值只保留最相关的一条（实测相关对 0.4056、无关对 0，取 0.3 分界）
  assert.equal(topK(query, items, (item) => vec(item.text), 5, 0.3).length, 1)
})

// ---------- index + search（哈希后端端到端） ----------

ragUseMemoryOnly()
useSettings.setState({ ragSemantic: false }) // node 无 WebGPU：钉死哈希端，链路可测
useSettings.setState({ ragIndexChats: false })
useWorkspace.setState({ enabled: true })

const putFile = (path, content, updatedAt) => {
  const prev = useWorkspace.getState().files
  useWorkspace.setState({
    files: {
      ...prev,
      [path]: {
        path,
        content,
        mime: 'text/plain',
        encoding: 'text',
        size: content.length,
        updatedAt,
        createdAt: updatedAt,
      },
    },
  })
}

test('buildIndex + searchRag：工作区文件语义检索端到端（哈希端）', async () => {
  await rag.clearRagIndex()
  putFile('notes/umbrella.md', '白露是雨巷尽头的伞匠，桐油纸伞手艺全城第一。', 1000)
  putFile('notes/finance.md', '本季度营收增长十二个百分点，毛利率持平。', 1000)
  await rag.buildIndex()
  const state = rag.useRag.getState()
  assert.ok(state.chunkCount >= 2)
  assert.equal(state.byBackend.hash, state.chunkCount)
  assert.equal(state.byBackend.webgpu, 0)
  const hits = await rag.searchRag('伞匠桐油纸', { scope: 'workspace', topK: 3, minScore: 0.01 })
  assert.ok(hits.length > 0)
  assert.match(hits[0].record.title, /umbrella/, '最相关文档应排第一')
  assert.equal(hits[0].record.backend, 'hash')
})

test('增量：文档签名一致时检索不触发重建，文件变化后重建生效', async () => {
  const before = rag.useRag.getState().lastBuildAt
  await rag.searchRag('伞匠', { scope: 'workspace', topK: 1, minScore: 0.01 })
  assert.equal(rag.useRag.getState().lastBuildAt, before, '签名未变不应重建')
  putFile('notes/robot.md', '人形机器人关节模组选型对比：谐波减速器与行星滚柱丝杠。', 2000)
  await rag.searchRag('谐波减速器', { scope: 'workspace', topK: 2, minScore: 0.01 })
  assert.ok(rag.useRag.getState().lastBuildAt >= before)
  const hits = await rag.searchRag('谐波减速器', { scope: 'workspace', topK: 2, minScore: 0.01 })
  assert.ok(hits.some((hit) => hit.record.title.includes('robot')), '新文件应进索引')
})

test('删除文件后重建清掉孤儿块；clearRagIndex 全清', async () => {
  const prev = useWorkspace.getState().files
  const rest = Object.fromEntries(Object.entries(prev).filter(([path]) => !path.includes('umbrella')))
  useWorkspace.setState({ files: rest })
  await rag.buildIndex()
  const rows = await (await import('../src/services/rag/db.ts')).ragAll()
  assert.ok(!rows.some((row) => row.title.includes('umbrella')))
  await rag.clearRagIndex()
  assert.equal(rag.useRag.getState().chunkCount, 0)
})

test('computeSignature：随文件集合与索引范围开关变化', async () => {
  const sigA = await rag.computeSignature()
  putFile('notes/umbrella.md', '白露是雨巷尽头的伞匠。', 9999)
  const sigB = await rag.computeSignature()
  assert.notEqual(sigA, sigB)
  useSettings.setState({ ragIndexChats: true })
  const sigC = await rag.computeSignature()
  assert.notEqual(sigB, sigC)
  useSettings.setState({ ragIndexChats: false })
})

// ---------- 工具接线 ----------

test('聊天组索引：开启 ragIndexChats 后历史会话进索引并可被 scope=chat 命中', async () => {
  await rag.clearRagIndex()
  useWorkspace.setState({ files: {} })
  globalThis.__ragChats = [
    {
      id: 'sess-1',
      title: '部署备忘',
      updatedAt: 7000,
      archived: false,
      messages: [
        { id: 'm1', role: 'user', content: 'nginx 怎么转发 WebSocket？', files: [], createdAt: 1 },
        {
          id: 'm2',
          role: 'assistant',
          prefix: true,
          status: 'done',
          model: null,
          blocks: [{ type: 'text', text: '需要 proxy_http_version 1.1 并设置 Upgrade 头透传。' }],
          createdAt: 2,
        },
      ],
    },
  ]
  useSettings.setState({ ragIndexChats: true })
  await rag.buildIndex()
  assert.ok(rag.useRag.getState().chatDocs >= 1, '应至少索引一个聊天文档')
  const hits = await rag.searchRag('WebSocket Upgrade 转发', { scope: 'chat', topK: 3, minScore: 0.01 })
  assert.ok(hits.length > 0)
  assert.equal(hits[0].record.kind, 'chat')
  assert.match(hits[0].record.title, /部署备忘/)
  useSettings.setState({ ragIndexChats: false })
  globalThis.__ragChats = []
})

test('semantic_search 工具注册进 agent 注册表并受 ragEnabled 门控', async () => {
  const { RAG_TOOLS } = await import('../src/services/rag/tools.ts')
  assert.deepEqual(RAG_TOOLS.map((tool) => tool.id), ['semantic_search'])
  const { isAgentToolEnabled } = await import('../src/services/agent/agentToolSettings.ts')
  useSettings.setState({ ragEnabled: true })
  // 主开关未开时任何 agent 工具都不启用（既有语义），RAG 不例外
  assert.equal(isAgentToolEnabled('semantic_search'), false)
  const { setAgentToolsEnabled } = await import('../src/services/agent/agentToolSettings.ts')
  setAgentToolsEnabled(true)
  assert.equal(isAgentToolEnabled('semantic_search'), true)
  useSettings.setState({ ragEnabled: false })
  assert.equal(isAgentToolEnabled('semantic_search'), false)
  useSettings.setState({ ragEnabled: true })
})
