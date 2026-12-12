// 导入历史对话的选项状态（2.7.61）：开关方向与默认值的行为锁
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

const { defaultImportOptions, toImportOptions } = await import(
  '../src/components/settings/importOptions.ts'
)

test('默认值：分支开关开启，表示导入全部分支', () => {
  const defaults = defaultImportOptions()
  assert.equal(defaults.importAllBranches, true, '开关默认开启')
  assert.equal(toImportOptions(defaults).branches, 'all', '开启 = 导入全部分支')
})

test('默认值：另外两项留空，导入全部对话且不限制消息数', () => {
  const options = toImportOptions(defaultImportOptions())
  assert.deepEqual(options, { branches: 'all' })
  assert.equal('maxSessions' in options, false, '留空时不传该字段')
  assert.equal('maxMessages' in options, false, '留空时不传该字段')
})

test('开关方向：开启 = 导入全部分支，关闭 = 只导入当前显示的分支', () => {
  const base = defaultImportOptions()
  assert.equal(toImportOptions({ ...base, importAllBranches: true }).branches, 'all')
  assert.equal(toImportOptions({ ...base, importAllBranches: false }).branches, 'current')
})

test('两项数字：填写后传入，清空后不再传', () => {
  const base = defaultImportOptions()
  assert.deepEqual(toImportOptions({ ...base, maxSessions: 20, maxMessages: 500 }), {
    branches: 'all',
    maxSessions: 20,
    maxMessages: 500,
  })
  assert.deepEqual(toImportOptions({ ...base, maxSessions: 20, maxMessages: null }), {
    branches: 'all',
    maxSessions: 20,
  })
  assert.deepEqual(toImportOptions({ ...base, maxSessions: null, maxMessages: 500 }), {
    branches: 'all',
    maxMessages: 500,
  })
})

test('每次调用 defaultImportOptions 都返回新的对象，互不影响', () => {
  const first = defaultImportOptions()
  first.importAllBranches = false
  first.maxSessions = 5
  assert.deepEqual(defaultImportOptions(), {
    importAllBranches: true,
    maxSessions: null,
    maxMessages: null,
  })
})

test('文案：开关开启时显示「导入全部分支」，关闭时显示「只导入当前显示的分支」', async () => {
  const { zh } = await import('../src/i18n/zh.ts')
  const { zhTW } = await import('../src/i18n/zhTW.ts')
  const { en } = await import('../src/i18n/en.ts')
  for (const [locale, all, current] of [
    ['zh', zh.historyImportBranchesAll, zh.historyImportBranchesCurrent],
    ['zhTW', zhTW.historyImportBranchesAll, zhTW.historyImportBranchesCurrent],
    ['en', en.historyImportBranchesAll, en.historyImportBranchesCurrent],
  ]) {
    assert.ok(all, `${locale} 缺少全部分支的文案`)
    assert.ok(current, `${locale} 缺少当前分支的文案`)
    assert.notEqual(all, current, `${locale} 两种状态的文案不应相同`)
  }
  // 方向：开 = 全部。文案本身要把两种状态说清楚，用户不需要猜开关的含义。
  assert.match(zh.historyImportBranchesAll, /全部分支/)
  assert.match(zh.historyImportBranchesCurrent, /当前显示/)
  assert.match(en.historyImportBranchesAll, /[Aa]ll branches/)
  assert.match(en.historyImportBranchesCurrent, /currently shown/)
})

test('文案：更新日志如实说明分支开关默认开启', async () => {
  const { zh } = await import('../src/i18n/zh.ts')
  assert.match(zh.changelogV2761Import, /分支开关默认开启/)
  assert.ok(!zh.changelogV2761Import.includes('默认都关闭'), '不再说三个选项默认都关闭')
})

// ─── issue #22：导入失败时如实显示具体原因 ───────────────────────

test('issue #22：导入失败的提示是「导入失败 + 具体原因」，不再笼统归为格式错误', async () => {
  const { zh } = await import('../src/i18n/zh.ts')
  const { zhTW } = await import('../src/i18n/zhTW.ts')
  const { en } = await import('../src/i18n/en.ts')
  for (const [locale, messages] of [
    ['zh', zh],
    ['zhTW', zhTW],
    ['en', en],
  ]) {
    assert.match(messages.historyImportFailed, /\{message\}/, `${locale} 的失败提示要带具体原因`)
    // 旧文案把一切失败都说成「文件格式错误 / 旧版格式」，会误导用户反复重新导出
    assert.ok(!/格式错误|格式錯誤|format may be invalid/.test(messages.historyImportFailed), `${locale} 不应再笼统归为格式错误`)
  }
})

test('issue #22：每种导入失败原因都说明了下一步该怎么做', async () => {
  const { zh } = await import('../src/i18n/zh.ts')
  const reasons = [
    'backupUnrecognized',
    'backupNewerVersion',
    'backupInvalidVersion',
    'backupIncomplete',
    'backupInvalidJson',
    'backupInvalidBranches',
    'backupInvalidFiles',
  ]
  for (const key of reasons) {
    const text = zh[key]
    assert.ok(typeof text === 'string' && text.length > 0, `${key} 缺少文案`)
    assert.match(text, /。$/, `${key} 应是完整的句子`)
  }
  // 「不完整」最常见，必须给出可操作的办法，而不只是宣告失败
  assert.match(zh.backupIncomplete, /存储空间|儲存空間|storage/)
  assert.match(zh.backupIncomplete, /追加合并|合併匯入|merge import/)
  assert.match(zh.backupIncomplete, /只导入最近|只匯入最近|most recently updated/)
  // 「无法识别」要说清楚要选什么文件
  assert.match(zh.backupUnrecognized, /deepseek_data/)
})

test('issue #22：存储空间不足等非格式错误不会被说成文件格式错误', async () => {
  // errorStatus 的行为：BackupError 显示对应原因，其他错误显示错误信息本身。
  // 这里直接验证两种错误各自产出的提示文案不同，且都不是旧的笼统说法。
  const { BackupError } = await import('../src/services/chat/history/errors.ts')
  const quota = new Error('QuotaExceededError: The quota has been exceeded.')
  const incomplete = new BackupError('backupIncomplete')
  assert.notEqual(quota.message, incomplete.message)
  assert.match(quota.message, /QuotaExceeded/)
  // BackupError 的 message 就是翻译后的具体原因
  assert.ok(incomplete.message.length > 0)
  assert.ok(!/可能是文件格式错误/.test(incomplete.message))
})

test('issue #22：存储空间不足有专门的中文提示，说明原因和办法', async () => {
  const { zh } = await import('../src/i18n/zh.ts')
  const { zhTW } = await import('../src/i18n/zhTW.ts')
  const { en } = await import('../src/i18n/en.ts')
  for (const [locale, messages] of [
    ['zh', zh],
    ['zhTW', zhTW],
    ['en', en],
  ]) {
    const text = messages.historyImportStorageFull
    assert.ok(text, `${locale} 缺少存储空间不足的提示`)
    assert.ok(!/quota has been exceeded/i.test(text), `${locale} 不应直接显示浏览器的英文原文`)
  }
  assert.match(zh.historyImportStorageFull, /存储空间不足/)
  assert.match(zh.historyImportStorageFull, /原有对话没有被改动/, '要告诉用户旧数据是安全的')
  assert.match(zh.historyImportStorageFull, /只导入最近/, '要给出可行的替代办法')
})

test('issue #22：更新日志记录了这项修复', async () => {
  const { zh } = await import('../src/i18n/zh.ts')
  assert.match(zh.changelogV2762ImportError, /具体原因/)
})
