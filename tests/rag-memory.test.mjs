// 2.7.67 RAG×记忆耦合：长期记忆与网状节点进语义索引、可检索、可回生成、可浏览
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
// savedMemory 的提炼链路会摸到 api/transport 的构建期常量
globalThis.__API_ORIGIN__ = 'https://api.deepseek.com'

const src = new URL('../src/', import.meta.url)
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
export const loadSessionSummaries = async () => []
export const loadAllSessions = async () => []
export const saveFiles = async () => {}
`,
      }
    }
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

const { ragUseMemoryOnly } = await import('../src/services/rag/db.ts')
const { useSettings } = await import('../src/services/settings.ts')
const { useWorkspace } = await import('../src/services/workspace/store.ts')
const { addSavedMemory, useSavedMemories } = await import('../src/services/chat/savedMemory.ts')
const { addMemoryNode, useMemoryBank } = await import('../src/services/chat/memoryBank.ts')
const rag = await import('../src/services/rag/index.ts')

ragUseMemoryOnly()
useSettings.setState({ ragSemantic: false, ragIndexChats: false, memoryBankEnabled: true })
useWorkspace.setState({ enabled: true, files: {} })

test('记忆双库进语义索引：scope=memory 可命中，scope=workspace 不含', async () => {
  await rag.clearRagIndex()
  useSavedMemories.setState({ items: [] })
  useMemoryBank.setState({ nodes: [], edges: [] })
  const saved = addSavedMemory('用户养了一只叫煤球的黑色英短猫')
  assert.ok(saved)
  const node = addMemoryNode(
    { title: '煤球档案', content: '煤球怕打雷，雷夜会钻床底，爱吃冻干鲑鱼。', tags: [] },
    256,
    false
  )
  assert.ok(node)
  await rag.buildIndex()
  const state = rag.useRag.getState()
  assert.ok(state.chunkCount >= 2, '记忆与节点应各至少 1 块')
  const hits = await rag.searchRag('黑色英短猫 怕打雷', { scope: 'memory', topK: 5, minScore: 0.01 })
  assert.ok(hits.length >= 2)
  assert.ok(hits.every((hit) => hit.record.kind === 'memory'))
  const kinds = new Set(hits.map((hit) => hit.record.docId.split(':')[0]))
  assert.ok(kinds.has('mem') && kinds.has('node'), '长期记忆与网状节点都应命中')
  const ws = await rag.searchRag('黑色英短猫', { scope: 'workspace', topK: 5, minScore: 0.01 })
  assert.equal(ws.length, 0, '工作区范围不应混入记忆')
})

test('文档签名随记忆增删改变化，触发增量重建', async () => {
  const sigA = await rag.computeSignature()
  addSavedMemory('新增的偏好：代码注释一律中文')
  const sigB = await rag.computeSignature()
  assert.notEqual(sigA, sigB)
  const before = rag.useRag.getState().lastBuildAt
  await rag.searchRag('代码注释语言偏好', { scope: 'memory', topK: 3, minScore: 0.01 })
  assert.notEqual(rag.useRag.getState().lastBuildAt, before, '签名过期应触发重建')
  const hits = await rag.searchRag('代码注释语言偏好', { scope: 'memory', topK: 3, minScore: 0.01 })
  assert.ok(hits.some((hit) => hit.record.text.includes('注释一律中文')))
})

test('listDocuments 按文档聚合记忆块并标注来源', async () => {
  const docs = await rag.listDocuments()
  const memDocs = docs.filter((doc) => doc.kind === 'memory')
  assert.ok(memDocs.length >= 3, `应含 2 条长期记忆 + 1 个节点，实际 ${memDocs.length}`)
  for (const doc of memDocs) {
    assert.ok(doc.docId.startsWith('mem:') || doc.docId.startsWith('node:'))
    assert.ok(doc.chunks.length >= 1)
    assert.ok(doc.chunks.every((chunk) => chunk.text.length > 0))
    assert.ok(['hash', 'webgpu'].includes(doc.backend))
  }
  const nodeDoc = memDocs.find((doc) => doc.title.includes('煤球档案'))
  assert.ok(nodeDoc, '手动节点应能在索引文档里按标题找到（注：savedMemory 会自动同步 source:node，属既有耦合）')
})

test('工具与 UI 接线：scope 枚举、徽标、回生成按钮、三语键', () => {
  const read = (rel) => readFileSync(new URL(`../src/${rel}`, import.meta.url), 'utf8')
  const tools = read('services/rag/tools.ts')
  assert.match(tools, /enum: \['all', 'workspace', 'chat', 'memory'\]/)
  assert.match(tools, /node:'\)[\s\S]*网状节点/)
  const ui = read('components/settings/MemorySettings.tsx')
  assert.match(ui, /const RagExplorer = /)
  assert.match(ui, /searchRag\(q, \{ scope \}\)/)
  assert.match(ui, /addSavedMemory\(hit\.record\.text/)
  assert.match(ui, /addMemoryNode\(/)
  assert.match(ui, /listDocuments\(\)/)
  assert.match(ui, /<RagExplorer \/>/)
  const keys = [
    'ragSearchPlaceholder',
    'ragSearchButton',
    'ragSearching',
    'ragScope_all',
    'ragScope_workspace',
    'ragScope_chat',
    'ragScope_memory',
    'ragNoHits',
    'ragSearchFailed',
    'ragBadgeWorkspace',
    'ragBadgeChat',
    'ragBadgeNode',
    'ragBadgeSaved',
    'ragHitToSaved',
    'ragHitToNode',
    'ragHitSaved',
    'ragHitNodeAdded',
    'ragHitFailed',
    'ragBrowserButton',
    'ragBrowserCollapse',
    'ragBrowserEmpty',
    'ragBrowserChunks',
    'ragExplorerHint',
  ]
  for (const file of ['i18n/zh.ts', 'i18n/en.ts', 'i18n/zhTW.ts']) {
    const text = read(file)
    for (const key of keys) {
      assert.ok(text.includes(`${key}:`), `${file} 缺少 ${key}`)
    }
  }
})
