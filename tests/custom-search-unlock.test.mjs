// 2.7.68 反馈修复五点回归锁：
// ① 数据管理确定键移入输入框下方 ② 第三方模型自定义搜索解禁
// ③ APK WebView 摄像头权限 ④ 英文 connectorRow 窄屏换行 ⑤ mmskill 转 WebP
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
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
  load(url, context, next) {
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
globalThis.__API_ORIGIN__ = 'https://api.deepseek.com'

const { useSettings, DEFAULT_WEB_SEARCH_CHANNEL } = await import('../src/services/settings.ts')
const {
  WEB_SEARCH_TOOL_ID,
  customSearchReady,
  webSearchToolDefinition,
  resolveWebSearchTool,
} = await import('../src/services/agent/webSearchTools.ts')

const setChannel = (patch) =>
  useSettings.setState({ webSearchChannel: { ...DEFAULT_WEB_SEARCH_CHANNEL, ...patch } })

// ---------- ② 自定义搜索通道就绪判定 ----------

test('customSearchReady：仅 mode=custom 且端点非空才就绪', () => {
  setChannel({ mode: 'inherit', endpoint: 'https://s.test/search' })
  assert.equal(customSearchReady(), false, 'inherit 模式不算就绪')
  setChannel({ mode: 'custom', endpoint: '   ' })
  assert.equal(customSearchReady(), false, '空白端点不算就绪')
  setChannel({ mode: 'custom', endpoint: 'https://s.test/search' })
  assert.equal(customSearchReady(), true)
})

test('webSearchToolDefinition：形状是客户端工具（有 input_schema、无 type 字段）', () => {
  const def = webSearchToolDefinition()
  assert.equal(def.name, WEB_SEARCH_TOOL_ID)
  assert.equal(typeof def.description, 'string')
  assert.ok(def.description.length > 20, '描述要足以让模型知道何时调用')
  assert.equal(def.input_schema.type, 'object')
  assert.deepEqual(def.input_schema.required, ['query'])
  // providerStream 会把带 type 的工具判为 DeepSeek 服务端工具并拒绝，必须没有
  assert.equal('type' in def, false, '顶层不能有 type 字段')
})

test('resolveWebSearchTool：未就绪不解析、就绪解析出可执行工具', () => {
  setChannel({ mode: 'inherit', endpoint: '' })
  assert.equal(resolveWebSearchTool(WEB_SEARCH_TOOL_ID), undefined)
  assert.equal(resolveWebSearchTool('semantic_search'), undefined, '非 web_search 一律不接管')
  setChannel({ mode: 'custom', endpoint: 'https://s.test/search' })
  const tool = resolveWebSearchTool(WEB_SEARCH_TOOL_ID)
  assert.ok(tool)
  assert.equal(tool.id, WEB_SEARCH_TOOL_ID)
  assert.equal(tool.requiresApproval, false, '搜索是只读网络操作，不弹确认')
  assert.equal(typeof tool.run, 'function')
})

// ---------- ① 数据管理确定键移入输入框下方 ----------

test('ApiKeyField：移动端整行确定键内联在输入框下方', () => {
  const tsx = readFileSync(new URL('components/settings/ApiKeyField.tsx', src), 'utf8')
  assert.match(tsx, /isMobile \? <ApiKeyConfirm editor=\{editor\} \/>/, '确定键须在 ApiKeyField 内渲染')
  // 内联调用必须出现在 API Key 输入 cell 之后、其它 provider cell 之前
  const keyCell = tsx.indexOf("t('apiKeyPlaceholder')")
  const inline = tsx.indexOf('<ApiKeyConfirm editor={editor} />')
  const modelCell = tsx.indexOf("t('apiManualModel')")
  assert.ok(keyCell > 0 && inline > keyCell, '确定键在 Key 输入框之后')
  assert.ok(modelCell > inline, '确定键在模型 ID 区块之前，即紧跟输入框')
})

test('SettingsDialog / AccountSettings：不再在页面底部重复渲染确定键', () => {
  const dialog = readFileSync(new URL('components/settings/SettingsDialog.tsx', src), 'utf8')
  const account = readFileSync(new URL('components/settings/AccountSettings.tsx', src), 'utf8')
  assert.doesNotMatch(dialog, /<ApiKeyConfirm/, 'Dialog 不再直接渲染，改由 ApiKeyField 内联')
  assert.doesNotMatch(account, /<ApiKeyConfirm/, 'Account 同理')
})

// ---------- ③ APK WebView 摄像头权限 ----------

test('MainActivity：onPermissionRequest 处理 VIDEO_CAPTURE 并申请 CAMERA', () => {
  const java = readFileSync(
    new URL('../android/src/com/xiaohuangbo/deepseekunrestricted/MainActivity.java', import.meta.url),
    'utf8'
  )
  assert.match(java, /RESOURCE_VIDEO_CAPTURE/, '必须识别视频捕获资源')
  assert.match(java, /Manifest\.permission\.CAMERA/, '必须申请系统 CAMERA 权限')
  assert.match(java, /MEDIA_REQUEST/, '音视频统一走一个请求码，回调按实际授予 grant 子集')
  // 旧逻辑「非音频直接 deny」必须消失
  assert.doesNotMatch(java, /!wantsAudio \|\| awaitingMicPermission/, '不能再因非音频就 deny')
})

test('AndroidManifest：声明 CAMERA 权限与可选摄像头特性', () => {
  const xml = readFileSync(new URL('../android/AndroidManifest.xml', import.meta.url), 'utf8')
  assert.match(xml, /uses-permission android:name="android\.permission\.CAMERA"/)
  assert.match(xml, /uses-feature android:name="android\.hardware\.camera"[^>]*required="false"/)
})

// ---------- ④ 英文 connectorRow 窄屏换行 ----------

test('Settings.module.css：窄屏 connectorRow 允许换行且标题占满整行', () => {
  const css = readFileSync(new URL('components/settings/Settings.module.css', src), 'utf8')
  const block = css.slice(css.indexOf('@media not all and (min-width: 768px)'))
  assert.match(block, /\.connectorRow\s*\{[^}]*flex-wrap:\s*wrap/, 'connectorRow 窄屏可换行')
  assert.match(block, /\.connectorRow \.text\s*\{[^}]*flex:\s*1 1 100%/, '标题/描述独占一行')
})

// ---------- ⑤ mmskill 教学图转 WebP ----------

test('mmskill：教学图已转 WebP，catalog 引用与磁盘一致', () => {
  const catalog = readFileSync(new URL('services/lab/mmskillCatalog.ts', src), 'utf8')
  const refs = [...catalog.matchAll(/file:\s*"([^"]+)"/g)].map((m) => m[1])
  assert.ok(refs.length >= 46, `catalog 应有大量图引用，实得 ${refs.length}`)
  for (const ref of refs) {
    assert.ok(
      /\.(webp|jpe?g)$/.test(ref),
      `catalog 图引用应已是 webp/jpeg，残留：${ref}`
    )
  }
  // 无图回退分支仍产 PNG（renderNcvaFigure），源图与渲染管线格式一致
  const engine = readFileSync(new URL('services/lab/mmskill.ts', src), 'utf8')
  assert.match(engine, /toBlob\(resolve, 'image\/webp', 0\.92\)/, 'over-figure 渲染输出须为 webp')
})

test('mmskill：public 目录无残留 PNG，bytes 字段为磁盘实际大小', () => {
  const root = new URL('../public/mmskill/', import.meta.url)
  const walk = (dir) => {
    const out = []
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = new URL(e.name + (e.isDirectory() ? '/' : ''), dir)
      if (e.isDirectory()) {
        out.push(...walk(p))
      } else {
        out.push(p)
      }
    }
    return out
  }
  const files = walk(root)
  assert.equal(files.filter((f) => f.pathname.endsWith('.png')).length, 0, '不应残留 PNG')
  const catalog = readFileSync(new URL('services/lab/mmskillCatalog.ts', src), 'utf8')
  // 追踪每个 file 引用所属的 attack id（同名 example-a.webp 分散在各目录）
  const idMarks = [...catalog.matchAll(/\bid:\s*"([a-z0-9_-]+)"/g)].map((m) => [m.index, m[1]])
  const attackBefore = (pos) => {
    let cur = null
    for (const [ipos, iid] of idMarks) {
      if (ipos < pos) {
        cur = iid
      } else {
        break
      }
    }
    return cur
  }
  let checked = 0
  for (const m of catalog.matchAll(
    /file:\s*"([^"]+\.webp)"\s*,\s*w:\s*\d+,\s*h:\s*\d+,\s*bytes:\s*(\d+)/g
  )) {
    const attack = attackBefore(m.index)
    const disk = files.find(
      (f) => f.pathname.includes('/' + attack + '/') && f.pathname.endsWith('/' + m[1])
    )
    assert.ok(disk, `磁盘应有 ${attack}/${m[1]}`)
    assert.equal(statSync(disk).size, Number(m[2]), `${attack}/${m[1]} 的 bytes 应与磁盘一致`)
    checked += 1
  }
  assert.ok(checked >= 40, `至少校验 40 个 bytes，实得 ${checked}`)
})
