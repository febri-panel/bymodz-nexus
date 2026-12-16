// 2.7.67 需求1：世界书 × 角色卡联动——SessionTavern.bookIds 会话附加通道
// （planTavernTurn 消费侧行为 + store/UI 接线静态核对 + 三语文案齐备）
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { test } from 'node:test'

const src = new URL('../src/', import.meta.url)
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
})

const storage = new Map()
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: (key) => storage.delete(key),
  },
  configurable: true,
})

const { useTavern } = await import('../src/services/tavern/tavernStore.ts')
const { planTavernTurn } = await import('../src/services/chat/tavernTurn.ts')

const reset = () => {
  storage.clear()
  useTavern.setState({ cards: [], books: [], presets: [], persona: '', userName: '' })
}

const baseCard = {
  id: 'card-1',
  spec: 'v2',
  name: '白露',
  description: '雨巷尽头的伞匠。',
  personality: '寡言，重诺。',
  scenario: '',
  firstMes: '雨停了。',
  alternateGreetings: [],
  mesExample: '',
  systemPrompt: '',
  creatorNotes: '',
  tags: [],
  avatar: '',
  createdAt: 1,
  updatedAt: 1,
}

const book = (id, name, content) => ({
  id,
  name,
  entries: [
    {
      id: `${id}-e1`,
      keys: [],
      secondaryKeys: [],
      comment: '',
      content,
      constant: true,
      selective: false,
      caseSensitive: false,
      wholeWord: true,
      useRegex: false,
      order: 100,
      depth: 4,
      position: 'defs',
      enabled: true,
    },
  ],
  recursive: false,
  scanDepth: 2,
  budgetTokens: 1024,
})

test('planTavernTurn：无卡绑定时会话 bookIds 也能注入世界书', () => {
  reset()
  useTavern.getState().upsertCard(baseCard)
  useTavern.getState().upsertBook(book('book-x', '会话书', '会话附加书的内容：潮汐锁定。'))
  const plan = planTavernTurn({ cardId: 'card-1', bookIds: ['book-x'] }, '你好', [], '我')
  assert.ok(plan && plan.system.includes('潮汐锁定'), '会话附加世界书应进系统提示')
})

test('planTavernTurn：卡自带 + 会话附加同时生效，重复 id 只注入一次', () => {
  reset()
  useTavern.getState().upsertCard({ ...baseCard, bookId: 'book-c' })
  useTavern.getState().upsertBook(book('book-c', '卡书', '卡书的标记AB。'))
  useTavern.getState().upsertBook(book('book-s', '会话书', '会话书的标记CD。'))
  const plan = planTavernTurn(
    { cardId: 'card-1', bookIds: ['book-c', 'book-s', 'book-s', ''] },
    '你好',
    [],
    '我'
  )
  assert.ok(plan)
  assert.ok(plan.system.includes('标记AB'))
  assert.ok(plan.system.includes('标记CD'))
  assert.equal(
    plan.system.split('卡书的标记AB').length - 1,
    1,
    '重复引用同一本书不应注入两次'
  )
})

test('planTavernTurn：bookIds 引用不存在的书静默忽略，不影响装配', () => {
  reset()
  useTavern.getState().upsertCard(baseCard)
  const plan = planTavernTurn({ cardId: 'card-1', bookIds: ['ghost'] }, '你好', [], '我')
  assert.ok(plan && plan.system.includes('白露'))
})

// ---------- 接线核对（store 写入口 / UI 组件 / 三语文案） ----------

const read = (rel) => readFileSync(new URL(`../src/${rel}`, import.meta.url), 'utf8')

test('chat/store 提供 setSessionTavernBooks 写入口并钳上限', () => {
  const store = read('services/chat/store.ts')
  assert.match(store, /export const setSessionTavernBooks = \(/)
  assert.match(store, /TAVERN_LIMITS\.SESSION_BOOKS/)
  assert.match(store, /bookIds: undefined/)
  const types = read('services/tavern/types.ts')
  assert.match(types, /SESSION_BOOKS: 20,/)
})

test('会话页把世界书勾选并入合并横幅 TavernSessionBar，卡自带的书恒开', () => {
  const view = read('components/session/SessionView.tsx')
  assert.match(view, /const TavernSessionBar = /)
  assert.match(view, /<TavernSessionBar/)
  // 三条并一块（2.7.67 反馈2）：旧的独立两条组件不再存在
  assert.doesNotMatch(view, /const TavernBooksBar = /)
  assert.doesNotMatch(view, /const TavernGroupIntroBar = /)
  assert.match(view, /setSessionTavernBooks\(session\.id, next\)/)
  assert.match(view, /disabled=\{fromCard\}/)
})

test('酒馆世界书页签展示用法提示，三语新键齐备', () => {
  const tavern = read('components/tavern/TavernView.tsx')
  assert.match(tavern, /tavernBooksUsageHint/)
  const keys = [
    'tavernBooksUsageHint',
    'tavernBooksBarSummary',
    'tavernBooksBarExpand',
    'tavernBooksBarCollapse',
    'tavernBooksBarClear',
    'tavernBooksBarHint',
    'tavernBooksBarSaved',
    'tavernBooksFromCard',
    'tavernBooksBarEmpty',
  ]
  for (const file of ['i18n/zh.ts', 'i18n/en.ts', 'i18n/zhTW.ts']) {
    const text = read(file)
    for (const key of keys) {
      assert.ok(text.includes(`${key}:`), `${file} 缺少 ${key}`)
    }
  }
})
