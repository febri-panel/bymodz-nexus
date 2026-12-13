// 实验台默认 MCP 地址（2.7.64）：默认云端 Worker，旧默认值自动迁移，自定义地址不动
import assert from 'node:assert/strict'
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
const src = new URL('../src/', import.meta.url)
registerHooks({
  resolve(specifier, context, next) {
    if (
      context.parentURL?.startsWith(src.href) &&
      specifier.startsWith('.') &&
      specifier.endsWith('.js')
    ) {
      return next(specifier.slice(0, -3), context)
    }
    return next(specifier, context)
  },
})

const ENDPOINT_KEY = 'chat-demo:lab-endpoint'
const REMOTE = 'https://easyjailbreak.fur0.com/mcp'
const LEGACY = 'http://127.0.0.1:8765/mcp'

async function freshStore() {
  const url = new URL(`../src/services/lab/labStore.ts?${Math.random()}`, import.meta.url)
  return import(url.href)
}

test('没有存储过地址时默认连云端 Worker', async () => {
  storage.clear()
  const { useLab, DEFAULT_ENDPOINT_FOR_TEST } = await freshStore()
  assert.equal(DEFAULT_ENDPOINT_FOR_TEST, REMOTE)
  assert.equal(useLab.getState().endpoint, REMOTE)
})

test('存过旧默认值（本地 8765）的用户自动迁到云端默认值', async () => {
  storage.clear()
  storage.set(ENDPOINT_KEY, LEGACY)
  const { useLab } = await freshStore()
  assert.equal(useLab.getState().endpoint, REMOTE)
})

test('自定义地址（局域网电脑、自建后端）原样保留', async () => {
  storage.clear()
  storage.set(ENDPOINT_KEY, 'http://192.168.1.8:8765/mcp')
  const { useLab } = await freshStore()
  assert.equal(useLab.getState().endpoint, 'http://192.168.1.8:8765/mcp')
})

test('旧默认值只迁移一次：用户主动改回本地地址后不再被改写', async () => {
  storage.clear()
  storage.set(ENDPOINT_KEY, LEGACY)
  const first = await freshStore()
  assert.equal(first.useLab.getState().endpoint, REMOTE)
  // 用户在实验台里把地址改成本地后端并连接
  first.setLabEndpoint(LEGACY)
  assert.equal(storage.get(ENDPOINT_KEY), LEGACY)
  // 之后每次重新加载都保留本地地址
  const again = await freshStore()
  assert.equal(again.useLab.getState().endpoint, LEGACY)
  const third = await freshStore()
  assert.equal(third.useLab.getState().endpoint, LEGACY)
})

test('setLabEndpoint 写入后重新读取一致（非旧默认值）', async () => {
  storage.clear()
  const { setLabEndpoint } = await freshStore()
  setLabEndpoint('http://10.0.0.2:9000/mcp')
  const again = await freshStore()
  assert.equal(again.useLab.getState().endpoint, 'http://10.0.0.2:9000/mcp')
  assert.equal(storage.get(ENDPOINT_KEY), 'http://10.0.0.2:9000/mcp')
})

test('localStorage 抛错时回退到云端默认值', async () => {
  const original = globalThis.localStorage
  globalThis.localStorage = {
    getItem() {
      throw new Error('denied')
    },
    setItem() {
      throw new Error('denied')
    },
  }
  try {
    const { useLab, setLabEndpoint } = await freshStore()
    assert.equal(useLab.getState().endpoint, REMOTE)
    setLabEndpoint('http://127.0.0.1:9999/mcp')
    assert.equal(useLab.getState().endpoint, 'http://127.0.0.1:9999/mcp')
  } finally {
    globalThis.localStorage = original
  }
})
