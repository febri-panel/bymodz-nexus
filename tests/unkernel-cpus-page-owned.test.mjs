// CPU 数量归 unkernel 页面自己管（2.7.66）：宿主 URL 不再传 cpus/worker，
// 免得把页面内「设置 → 启动」里改的 CPU 每次启动都覆盖掉。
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
globalThis.window = globalThis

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

async function freshConfig() {
  const url = new URL(`../src/services/unkernel/config.ts?${Math.random()}`, import.meta.url)
  return import(url.href)
}

test('默认 URL 不含 cpus / worker，CPU 交给页面', async () => {
  storage.clear()
  const { unkernelUrl, unkernelConfig } = await freshConfig()
  const params = new URLSearchParams(unkernelUrl().split('?')[1])
  assert.ok(!params.has('cpus'), 'URL 不应再传 cpus')
  assert.ok(!params.has('worker'), 'URL 不应再传 worker')
  // 其余机型参数照旧由宿主传（distro / datasize / net / sound / display / data）
  assert.equal(params.get('distro'), unkernelConfig().distro)
  assert.ok(params.has('datasize'))
  assert.ok(params.has('net'))
})

test('配置里没有 cpus / worker 字段', async () => {
  storage.clear()
  const { unkernelConfig } = await freshConfig()
  const config = unkernelConfig()
  assert.ok(!('cpus' in config), 'config 不应再有 cpus')
  assert.ok(!('worker' in config), 'config 不应再有 worker')
})

test('旧存档里的 cpus / worker 被忽略，不影响其它字段', async () => {
  storage.clear()
  storage.set('chat-demo:unkernel-config', JSON.stringify({ distro: 'debian', cpus: 4, worker: true }))
  const { unkernelConfig, unkernelUrl } = await freshConfig()
  const config = unkernelConfig()
  assert.equal(config.distro, 'debian')
  assert.ok(!('cpus' in config))
  assert.ok(!params_has(unkernelUrl(), 'cpus'))
})

function params_has(url, key) {
  return new URLSearchParams(url.split('?')[1]).has(key)
}
