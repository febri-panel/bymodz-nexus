// issue #22：酒馆会话（角色卡 / 世界书 / 预设绑定 + 多候选回复）随历史归档导出并还原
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
globalThis.__API_ORIGIN__ = 'https://api.deepseek.com'
globalThis.window = {
  location: { origin: 'https://chat-unrestricted.fur0.com', pathname: '/', search: '', hash: '' },
  history: { replaceState() {} },
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (id) => clearTimeout(id),
}
const src = new URL('../src/', import.meta.url)
// chat/db.ts 依赖 IndexedDB：端到端用例需要真实的 ZIP 读写，这里从一开始就换成内存实现
// （必须在任何源码模块加载之前注册，模块缓存按最终 URL 存取，晚注册不会重新求值）。
const DB_URL = new URL('../src/services/chat/db.ts', import.meta.url).href
globalThis.__tavernDb = { sessions: [], files: [], originals: new Map() }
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
    if (url === DB_URL) {
      return {
        format: 'module',
        shortCircuit: true,
        source: `
          const store = () => globalThis.__tavernDb
          export const addStagingSessions = async (sessions) => { store().sessions.push(...sessions) }
          export const saveStagingFiles = async (files) => { store().files.push(...files) }
          export const updateStagingFileTypes = async () => {}
          export const loadFile = async (id) => store().originals.get(id)
        `,
      }
    }
    if (
      (url.endsWith('.txt') || url.endsWith('.md')) &&
      url.startsWith(new URL('../', import.meta.url).href)
    ) {
      return {
        format: 'module',
        shortCircuit: true,
        source: `export default ${JSON.stringify(readFileSync(new URL(url), 'utf8'))}`,
      }
    }
    return next(url, context)
  },
})

const { toSessionFile } = await import('../src/services/chat/history/toArchive.ts')
const { readSessionFile } = await import('../src/services/chat/history/schema.ts')
const { toLocalSession } = await import('../src/services/chat/history/toLocal.ts')

const noImage = () => null

const user = (id, parentId, content) => ({
  id,
  role: 'user',
  createdAt: 1700000000000,
  content,
  files: [],
  parentId,
})
const assistant = (id, parentId, text, extra = {}) => ({
  id,
  role: 'assistant',
  createdAt: 1700000001000,
  model: null,
  status: 'done',
  thinking: false,
  search: false,
  prefix: false,
  blocks: [{ type: 'text', text }],
  parentId,
  ...extra,
})

const fullTavern = {
  cardId: 'card-alice',
  cardIds: ['card-alice', 'card-bob'],
  bookIds: ['book-world', 'book-extra'],
  presetId: 'preset-novel',
  authorNote: { content: '保持第二人称现在时', depth: 4, enabled: true },
  userName: '旅人',
  persona: '一位沉默的剑客',
  personaId: 'persona-swordsman',
  greetingIndex: 2,
  groupIntro: '酒馆的角落里，炉火正旺。',
  templateId: 'template-custom',
  regexIds: ['regex-1', 'regex-2'],
  quickReplies: [
    { id: 'qr-1', label: '继续', text: '请继续往下写' },
    { id: 'qr-2', label: '战斗', text: '拔剑迎战 {{char}}' },
  ],
}

/** 一个带多候选回复的酒馆会话 */
const tavernSession = (extra = {}) => {
  const u1 = user('u1', null, '你走进酒馆')
  const a1 = assistant('a1', 'u1', '候选乙', {
    swipes: ['候选甲', '候选乙', '候选丙'],
    swipeIndex: 1,
  })
  u1.selectedChildId = 'a1'
  return {
    id: 'tavern-1',
    title: '炉火旁的对话',
    createdAt: 1700000000000,
    updatedAt: 1700000002000,
    messages: [u1, a1],
    rootMessageId: 'u1',
    tavern: fullTavern,
    ...extra,
  }
}

/** 导出 → JSON → 校验 → 还原 */
const roundTrip = (session, options) =>
  toLocalSession(
    readSessionFile(JSON.parse(JSON.stringify(toSessionFile(session, noImage)))),
    options
  ).session

// ─── 导出 ───────────────────────────────────────────────────────

test('导出：酒馆绑定信息写入归档的 tavern 字段', () => {
  const file = toSessionFile(tavernSession(), noImage)
  assert.deepEqual(file.tavern, fullTavern)
})

test('导出：多候选回复写入 swipes，正文片段是当前选中的那一条', () => {
  const file = toSessionFile(tavernSession(), noImage)
  const reply = file.messages[1]
  assert.deepEqual(reply.swipes, { swipes: ['候选甲', '候选乙', '候选丙'], swipe_index: 1 })
  // 归档里的正文与选中的候选一致
  const body = reply.fragments.filter((item) => item.type === 'RESPONSE').map((item) => item.content).join('')
  assert.equal(body, '候选乙')
})

test('导出：正文与选中候选不一致时，归档以选中的候选为准', () => {
  // blocks 里是候选甲，但 swipeIndex 指向候选丙（异常数据）
  const session = tavernSession()
  session.messages = [
    user('u1', null, '你走进酒馆'),
    assistant('a1', 'u1', '候选甲', { swipes: ['候选甲', '候选乙', '候选丙'], swipeIndex: 2 }),
  ]
  session.messages[0].selectedChildId = 'a1'
  const file = toSessionFile(session, noImage)
  const body = file.messages[1].fragments.filter((item) => item.type === 'RESPONSE').map((item) => item.content).join('')
  assert.equal(body, '候选丙', '导出的正文是选中的候选，导入后正文与下标对得上')
})

test('导出：只替换第一个正文段，模板正文与后续正文段保持原样', () => {
  const reply = assistant('a1', 'u1', '', {
    swipes: ['候选一', '候选二'],
    swipeIndex: 1,
    blocks: [
      { type: 'thinking', thinking: '先想一想' },
      { type: 'text', text: '旧的正文' },
      { type: 'text', text: '工具步骤之后的说明', isTemplate: false },
      { type: 'text', text: '服务端模板', isTemplate: true },
    ],
  })
  const session = { ...tavernSession(), messages: [user('u1', null, '你好'), reply] }
  const file = toSessionFile(session, noImage)
  // 相邻的同类正文段会合并成一个 RESPONSE 片段（既有行为）
  const types = file.messages[1].fragments.map((item) => item.type + ':' + (item.content ?? ''))
  assert.deepEqual(types, [
    'THINK:先想一想',
    'RESPONSE:候选二工具步骤之后的说明',
    'TEMPLATE_RESPONSE:服务端模板',
  ])
  // 第一个正文段被替换成选中的候选；第二个正文段与模板正文保持原样
  assert.ok(types[1].includes('候选二'), '第一个正文段替换为选中的候选')
  assert.ok(!types[1].includes('旧的正文'), '原来的第一段正文不再出现')
  assert.ok(types[1].endsWith('工具步骤之后的说明'), '后续正文段保持原样')
})

test('导出：普通会话与单候选回复不写扩展字段，归档与之前一致', () => {
  const plain = {
    id: 'plain',
    title: null,
    createdAt: 1,
    updatedAt: 2,
    messages: [user('u1', null, '问题'), assistant('a1', 'u1', '回答')],
    rootMessageId: 'u1',
  }
  const file = toSessionFile(plain, noImage)
  assert.equal('tavern' in file, false)
  assert.equal('swipes' in file.messages[1], false)
  // 只有一个候选时同样不写
  const single = { ...plain, messages: [user('u1', null, '问题'), assistant('a1', 'u1', '回答', { swipes: ['回答'], swipeIndex: 0 })] }
  assert.equal('swipes' in toSessionFile(single, noImage).messages[1], false)
})

test('导出：swipeIndex 越界时钳在候选范围内', () => {
  const session = tavernSession()
  session.messages = [
    user('u1', null, '你好'),
    assistant('a1', 'u1', '候选一', { swipes: ['候选一', '候选二'], swipeIndex: 99 }),
  ]
  session.messages[0].selectedChildId = 'a1'
  const file = toSessionFile(session, noImage)
  assert.deepEqual(file.messages[1].swipes, { swipes: ['候选一', '候选二'], swipe_index: 1 })
})

// ─── 导入 ───────────────────────────────────────────────────────

test('往返：酒馆绑定信息完整还原', () => {
  const restored = roundTrip(tavernSession())
  assert.deepEqual(restored.tavern, fullTavern)
})

test('往返：多候选回复还原为 swipes 与 swipeIndex', () => {
  const restored = roundTrip(tavernSession())
  const reply = restored.messages[1]
  assert.deepEqual(reply.swipes, ['候选甲', '候选乙', '候选丙'])
  assert.equal(reply.swipeIndex, 1)
  assert.equal(reply.blocks[0].text, '候选乙', '正文是选中的候选')
})

test('兼容：旧版本导出（无 tavern / swipes）按普通会话导入，结果与之前一致', () => {
  const file = toSessionFile(tavernSession(), noImage)
  delete file.tavern
  delete file.messages[1].swipes
  const restored = toLocalSession(readSessionFile(JSON.parse(JSON.stringify(file)))).session
  assert.equal(restored.tavern, undefined)
  assert.equal(restored.messages[1].swipes, undefined)
  assert.equal(restored.messages[1].swipeIndex, undefined)
  assert.equal(restored.messages.length, 2)
})

test('兼容：DeepSeek 官方导出（没有扩展字段）不受影响', () => {
  const official = {
    id: 'official',
    title: '官方会话',
    pinned: false,
    current_message_id: 2,
    inserted_at: '2026-12-01T00:00:00.000Z',
    updated_at: '2026-12-01T00:00:00.000Z',
    messages: [
      { id: 1, parent_id: null, role: 'USER', status: 'FINISHED', thinking_enabled: false, search_enabled: false, accumulated_token_usage: 0, inserted_at: '2026-12-01T00:00:00.000Z', fragments: [{ type: 'REQUEST', content: '问题' }] },
      { id: 2, parent_id: 1, role: 'ASSISTANT', status: 'FINISHED', thinking_enabled: false, search_enabled: false, accumulated_token_usage: 0, inserted_at: '2026-12-01T00:00:00.000Z', fragments: [{ type: 'RESPONSE', content: '回答' }] },
    ],
  }
  const restored = toLocalSession(readSessionFile(JSON.parse(JSON.stringify(official)))).session
  assert.equal(restored.tavern, undefined)
  assert.equal(restored.messages[1].blocks[0].text, '回答')
})

test('容错：tavern 字段损坏时按普通会话导入，对话内容不丢', () => {
  for (const broken of [{}, { cardId: '' }, { cardId: 123 }, 'not-an-object', { cardId: 'ok', quickReplies: 'oops' }]) {
    const file = toSessionFile(tavernSession(), noImage)
    file.tavern = broken
    const restored = toLocalSession(readSessionFile(JSON.parse(JSON.stringify(file)))).session
    assert.equal(restored.tavern, undefined, `tavern=${JSON.stringify(broken)} 应被忽略`)
    assert.equal(restored.messages.length, 2, '对话内容仍然导入')
    assert.equal(restored.messages[0].content, '你走进酒馆')
  }
})

test('容错：swipes 字段损坏时按普通回复导入，正文不丢', () => {
  for (const broken of [{}, { swipes: ['只有一个'] }, { swipes: 'x', swipe_index: 0 }, { swipes: ['a', 'b'], swipe_index: -1 }]) {
    const file = toSessionFile(tavernSession(), noImage)
    file.messages[1].swipes = broken
    const restored = toLocalSession(readSessionFile(JSON.parse(JSON.stringify(file)))).session
    assert.equal(restored.messages[1].swipes, undefined, `swipes=${JSON.stringify(broken)} 应被忽略`)
    assert.equal(restored.messages[1].blocks[0].text, '候选乙', '正文仍然导入')
  }
})

test('容错：swipe_index 越界时钳在候选范围内', () => {
  const file = toSessionFile(tavernSession(), noImage)
  file.messages[1].swipes = { swipes: ['候选甲', '候选乙', '候选丙'], swipe_index: 50 }
  const restored = toLocalSession(readSessionFile(JSON.parse(JSON.stringify(file)))).session
  assert.equal(restored.messages[1].swipeIndex, 2)
})

test('容错：tavern 里的空值与非法项被剔除，有效部分保留', () => {
  const file = toSessionFile(tavernSession(), noImage)
  file.tavern = {
    cardId: 'card-alice',
    cardIds: ['card-bob', ''],
    presetId: '',
    userName: '旅人',
    quickReplies: [{ id: 'qr-1', label: '继续', text: '请继续' }],
  }
  const restored = toLocalSession(readSessionFile(JSON.parse(JSON.stringify(file)))).session
  assert.deepEqual(restored.tavern, {
    cardId: 'card-alice',
    cardIds: ['card-bob'],
    userName: '旅人',
    quickReplies: [{ id: 'qr-1', label: '继续', text: '请继续' }],
  })
})

test('导入选项：只导入当前分支、限制消息数时，酒馆绑定信息仍然保留', () => {
  for (const options of [{ branches: 'current' }, { maxMessages: 2 }, { branches: 'current', maxMessages: 2 }]) {
    const restored = roundTrip(tavernSession(), options)
    assert.deepEqual(restored.tavern, fullTavern, JSON.stringify(options))
  }
})

// ─── 端到端：真实 ZIP ───────────────────────────────────────────

const memory = globalThis.__tavernDb
const { exportArchive } = await import('../src/services/chat/history/exportArchive.ts')
const { importArchive } = await import('../src/services/chat/history/importArchive.ts')

test('端到端：导出的 ZIP 重新导入后，酒馆会话与多候选回复都在', async () => {
  memory.sessions = []
  memory.originals = new Map()
  const plain = {
    id: 'plain-1',
    title: '普通对话',
    createdAt: 1,
    updatedAt: 2,
    messages: [user('p1', null, '问题'), assistant('p2', 'p1', '回答')],
    rootMessageId: 'p1',
  }
  const blob = await exportArchive([tavernSession(), plain])
  const summary = await importArchive(new File([blob], 'deepseek_data-test.zip'))
  assert.deepEqual(summary, { total: 2, imported: 2, skippedBySessionLimit: 0 })
  const tavern = memory.sessions.find((session) => session.id === 'tavern-1')
  const normal = memory.sessions.find((session) => session.id === 'plain-1')
  assert.deepEqual(tavern.tavern, fullTavern)
  assert.deepEqual(tavern.messages[1].swipes, ['候选甲', '候选乙', '候选丙'])
  assert.equal(tavern.messages[1].swipeIndex, 1)
  assert.equal(tavern.messages[1].blocks[0].text, '候选乙')
  assert.equal(normal.tavern, undefined, '普通会话不会被误判为酒馆会话')
  assert.equal(normal.messages[1].swipes, undefined)
})
