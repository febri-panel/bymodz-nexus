// 2.7.67 反馈3 + 反馈1：世界书直接开聊（无卡 NARRATOR 会话）与懒加载统一加载动画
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
const { planTavernTurn, startBookChatSeed } = await import('../src/services/chat/tavernTurn.ts')

const reset = () => {
  storage.clear()
  useTavern.setState({ cards: [], books: [], presets: [], persona: '', userName: '' })
}

const book = (id, name) => ({
  id,
  name,
  entries: [
    {
      id: `${id}-e1`,
      keys: [],
      secondaryKeys: [],
      comment: '',
      content: `${name}的常量设定：双月同天。`,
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

test('planTavernTurn：无卡仅 bookIds 也能装配——NARRATOR 主段 + 书名 {{char}} + 常量注入', () => {
  reset()
  useTavern.getState().upsertBook(book('book-1', '云海纪'))
  const plan = planTavernTurn({ cardId: '', bookIds: ['book-1'] }, '我睁开眼', [], '我')
  assert.ok(plan, '纯世界书会话应返回装配计划而不是 null')
  assert.equal(plan.charName, '云海纪')
  assert.match(plan.system, /story world itself/, 'main 段应为叙述者指令')
  assert.match(plan.system, /双月同天/, '常量条目照常注入')
  assert.ok(!/You are {{char}}, a fictional character/.test(plan.system), '不应再带角色扮演主段')
})

test('planTavernTurn：无卡且书不存在 / 无书 → null（旧守卫语义不变）', () => {
  reset()
  assert.equal(planTavernTurn({ cardId: 'ghost' }, 'hi', [], '我'), null)
  assert.equal(planTavernTurn({ cardId: '', bookIds: ['ghost'] }, 'hi', [], '我'), null)
})

test('planTavernTurn：卡 + 纯世界书会话互不干扰——有卡时仍是角色主段', () => {
  reset()
  useTavern.getState().upsertCard({
    id: 'card-1',
    spec: 'v2',
    name: '白露',
    description: '伞匠。',
    personality: '',
    scenario: '',
    firstMes: '你好',
    alternateGreetings: [],
    mesExample: '',
    systemPrompt: '',
    creatorNotes: '',
    tags: [],
    avatar: '',
    createdAt: 1,
    updatedAt: 1,
  })
  useTavern.getState().upsertBook(book('book-2', '旧城'))
  const plan = planTavernTurn({ cardId: 'card-1', bookIds: ['book-2'] }, '伞', [], '我')
  assert.ok(plan)
  assert.equal(plan.charName, '白露')
  assert.match(plan.system, /双月同天/, '附加书内容仍注入')
  assert.ok(!/story world itself/.test(plan.system), '有卡时不切 NARRATOR')
})

test('startBookChatSeed：返回书名与用户名；坏 id 返回 null', () => {
  reset()
  useTavern.getState().upsertBook(book('book-1', '云海纪'))
  useTavern.getState().setUserName('说书人')
  const seed = startBookChatSeed('book-1')
  assert.equal(seed?.bookName, '云海纪')
  assert.equal(seed?.userName, '说书人')
  assert.equal(startBookChatSeed('ghost'), null)
})

// ---------- 接线核对 ----------

const read = (rel) => readFileSync(new URL(`../src/${rel}`, import.meta.url), 'utf8')

test('store 提供 startBookChat：空 cardId + 单书落会话', () => {
  const store = read('services/chat/store.ts')
  assert.match(store, /export const startBookChat = \(/)
  assert.match(store, /cardId: ''/)
  assert.match(store, /bookIds: \[seed\.bookId, \.\.\.extraBooks\]/)
  assert.match(store, /startBookChatSeed/)
})

test('酒馆世界书页签行内提供开始对话按钮', () => {
  const view = read('components/tavern/TavernView.tsx')
  assert.match(view, /startBookChat\(book\.id\)/)
  assert.match(view, /import \{[\s\S]*startBookChat[\s\S]*\} from '\.\.\/\.\.\/services\/chat\/store\.js'/)
})

test('会话横幅区分纯世界书叙述会话', () => {
  const view = read('components/session/SessionView.tsx')
  assert.match(view, /isBookOnly/)
  assert.match(view, /tavernBookSessionNotice/)
})

test('懒加载统一 ViewLoader：App 兜底 + 复用 ReadingBars + 三语键', () => {
  const loader = read('components/base/ViewLoader.tsx')
  assert.match(loader, /ReadingBars mode="loading"/)
  assert.match(loader, /t\('viewLoading'\)/)
  assert.ok(existsSync(new URL('../src/components/base/ViewLoader.module.css', import.meta.url)))
  const app = read('app/App.tsx')
  assert.match(app, /<Suspense fallback=\{<ViewLoader \/>\}/)
  assert.doesNotMatch(app, /fallback=\{null\}/)
  for (const file of ['i18n/zh.ts', 'i18n/en.ts', 'i18n/zhTW.ts']) {
    const text = read(file)
    assert.ok(text.includes('viewLoading:'), `${file} 缺 viewLoading`)
    assert.ok(text.includes('tavernBookSessionNotice:'), `${file} 缺 tavernBookSessionNotice`)
  }
})
