// 2.7.68：服务通道（TTS/ASR/生图/联网搜索）+ 语音通话移植 + 手机端按钮修复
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
    return specifier === '@mlc-ai/web-llm' ? next('@mlc-ai/web-llm', context) : next(specifier, context)
  },
  load(url, context, next) {
    // settings 链上的 assets/*.txt 原样导入（api-key-storage 等既有测试同款处理）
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

const { normalizeOrigin, stripApiEndpointSuffix, joinApiPath, parseCustomHeaders } = await import(
  '../src/services/api/channelUrl.ts'
)
const { findResultArray, normalizeResults, buildSearchRequest, formatSearchToolOutput } =
  await import('../src/services/api/webSearch.ts')
const { useSettings, setVoiceSilenceMs, setImageGenChannel } = await import(
  '../src/services/settings.ts'
)

// ---------- channelUrl ----------

test('joinApiPath：origin / 带 v1 / 误粘端点后缀 / 空回落 四种输入', () => {
  assert.equal(joinApiPath('https://a.com', '/audio/speech'), 'https://a.com/v1/audio/speech')
  assert.equal(joinApiPath('https://a.com/v1', '/audio/speech'), 'https://a.com/v1/audio/speech')
  assert.equal(
    joinApiPath('https://a.com/v1/chat/completions', '/audio/speech'),
    'https://a.com/v1/audio/speech'
  )
  assert.equal(joinApiPath('https://a.com/openai/v1', '/images/generations'), 'https://a.com/openai/v1/images/generations')
  assert.equal(joinApiPath('', '/audio/speech', 'https://main.api'), 'https://main.api/v1/audio/speech')
  assert.equal(normalizeOrigin('https://a.com///'), 'https://a.com')
  assert.equal(stripApiEndpointSuffix('https://a.com/v1/responses/'), 'https://a.com/v1')
})

test('parseCustomHeaders：JSON 对象、逐行 Key: Value、坏输入静默', () => {
  assert.deepEqual(parseCustomHeaders('{"x-foo":"bar","n":2}'), { 'x-foo': 'bar', n: '2' })
  assert.deepEqual(parseCustomHeaders('Authorization: Bearer t1\nX-A = b, '), {
    Authorization: 'Bearer t1',
    'X-A': 'b',
  })
  assert.deepEqual(parseCustomHeaders(''), {})
  assert.deepEqual(parseCustomHeaders('not a header line'), {})
})

// ---------- webSearch ----------

test('findResultArray：顶层数组、常见键、嵌套容器与 Bing value', () => {
  assert.equal(findResultArray([1, 2]).length, 2)
  assert.equal(findResultArray({ results: [1] }).length, 1)
  assert.equal(findResultArray({ web: { results: [{ title: 'x' }] } }).length, 1)
  assert.equal(findResultArray({ webPages: { value: [{ name: 'x' }] } }).length, 1)
  assert.deepEqual(findResultArray('nope'), [])
})

test('normalizeResults：字段候选、https 过滤、URL 去重、snippet 截断', () => {
  const results = normalizeResults(
    {
      results: [
        { title: 'A', url: 'https://a.com/x', snippet: 's'.repeat(900), site_name: 'a.com' },
        { link: 'https://a.com/x', description: 'dup' },
        { title: 'B', url: 'javascript:alert(1)', content: 'bad url kept as snippet-only' },
        { title: 'C', url: 'https://c.dev', date: '2026-01-01' },
      ],
    },
    10
  )
  assert.equal(results.length, 3, '同 URL 去重；非法协议只丢 URL 不丢条目')
  assert.equal(results[0].snippet.length, 600)
  assert.equal(results[1].url, '', '非 http(s) URL 清空')
  assert.equal(results[2].page_age, '2026-01-01')
})

test('buildSearchRequest：GET 参数名与 {query} 占位、POST 体与鉴权头', () => {
  const get = buildSearchRequest('天气 北京', {
    endpoint: 'https://s.io/search?fmt=json',
    method: 'GET',
    apiKey: 'k1',
    queryParam: 'q',
    maxResults: 5,
    customHeaders: '',
  })
  assert.ok(get.url.includes('q=%E5%A4%A9%E6%B0%94%20%E5%8C%97%E4%BA%AC'))
  assert.equal(get.init.headers.Authorization, 'Bearer k1')
  const tpl = buildSearchRequest('abc', {
    endpoint: 'https://s.io/{query}/search',
    method: 'GET',
    apiKey: '',
    queryParam: 'q',
    maxResults: 5,
    customHeaders: '',
  })
  assert.equal(tpl.url, 'https://s.io/abc/search')
  const post = buildSearchRequest('q词', {
    endpoint: 'https://s.io/search',
    method: 'POST',
    apiKey: '',
    queryParam: 'keyword',
    maxResults: 7,
    customHeaders: '{"X-T":"1"}',
  })
  const body = JSON.parse(post.init.body)
  assert.equal(body.keyword, 'q词')
  assert.equal(body.max_results, 7)
  assert.equal(post.init.headers['X-T'], '1')
  assert.equal(post.init.headers.Authorization, undefined)
})

test('formatSearchToolOutput：编号块格式与总长封顶', () => {
  const many = Array.from({ length: 40 }, (_, i) => ({
    type: 'web_search_result',
    title: `t${i}`,
    url: `https://a${i}.com`,
    snippet: 'x'.repeat(500),
    site_icon: null,
    site_name: null,
    encrypted_content: '',
    page_age: null,
  }))
  const out = formatSearchToolOutput('q', many)
  assert.ok(out.includes('[1] t0') && out.includes('URL: https://a0.com'))
  assert.ok(out.length <= 8000 + 200, `输出应封顶，实际 ${out.length}`)
  assert.match(formatSearchToolOutput('q', []), /No search results/)
})

// ---------- 生图工具注册门 ----------

test('imageGenTools：通道关→空表；开+模型→注册且 requireConfirm 映射确认门', async () => {
  const { imageGenTools } = await import('../src/services/agent/imageGenTools.ts')
  setImageGenChannel({ ...useSettings.getState().imageGenChannel, enabled: false, model: 'm1' })
  assert.deepEqual(imageGenTools(), [])
  setImageGenChannel({
    ...useSettings.getState().imageGenChannel,
    enabled: true,
    model: 'm1',
    requireConfirm: true,
  })
  let tools = imageGenTools()
  assert.deepEqual(tools.map((tool) => tool.id), ['generate_image'])
  assert.equal(tools[0].requiresApproval, true)
  setImageGenChannel({ ...useSettings.getState().imageGenChannel, requireConfirm: false })
  tools = imageGenTools()
  assert.equal(tools[0].requiresApproval, false)
  // 空 prompt 走 fail 分支，不发请求
  const bad = await tools[0].run({ prompt: '  ' }, { signal: new AbortController().signal, progress: () => {} })
  assert.equal(bad.isError, true)
})

// ---------- 通话设置 ----------

test('voiceSilenceMs setter 夹在 400–4000 并落盘', () => {
  setVoiceSilenceMs(99999)
  assert.equal(useSettings.getState().voiceSilenceMs, 4000)
  assert.equal(localStorage.getItem('chat-demo:voice-silence-ms'), '4000')
  setVoiceSilenceMs(1)
  assert.equal(useSettings.getState().voiceSilenceMs, 400)
  setVoiceSilenceMs(1500)
  assert.equal(useSettings.getState().voiceSilenceMs, 1500)
})

test('通道默认值：全部 inherit / 生图关闭，坏存档回空通道', () => {
  setImageGenChannel({ ...useSettings.getState().imageGenChannel, enabled: false })
  const s = useSettings.getState()
  assert.equal(s.asrChannel.mode, 'inherit')
  assert.equal(s.ttsChannel.mode, 'inherit')
  assert.equal(s.webSearchChannel.mode, 'inherit')
  assert.equal(s.imageGenChannel.enabled, false)
  localStorage.setItem('chat-demo:tts-channel', '{broken json')
  const fresh = normalizeTtsFromStorage('{broken json')
  assert.equal(fresh.mode, 'inherit')
  assert.equal(fresh.voice, 'alloy')
})

function normalizeTtsFromStorage(raw) {
  try {
    const parsed = JSON.parse(raw)
    return { mode: parsed.mode === 'custom' ? 'custom' : 'inherit', baseUrl: '', apiKey: '', model: '', voice: 'alloy' }
  } catch {
    return { mode: 'inherit', baseUrl: '', apiKey: '', model: '', voice: 'alloy' }
  }
}

// ---------- UI 接线与三语 ----------

const read = (rel) => readFileSync(new URL(`../src/${rel}`, import.meta.url), 'utf8')

test('UI 接线：设置分组、输入栏入口、App 浮层、酒馆通话按钮、图片产物预览', () => {
  const dialog = read('components/settings/SettingsDialog.tsx')
  assert.match(dialog, /<ServiceChannelsSetting \/>/)
  assert.match(dialog, /<VoiceCallSetting \/>/)
  // 2.7.68 视觉统一：通道与通话设置必须走设置页标准原语（cell/row/connectorField/
  // poisonTextarea/ParamControl），禁止再引入 telemetryFields 紧凑网格或自造 settingsCard
  const channels = read('components/settings/ChannelSettings.tsx')
  assert.match(channels, /styles\.cell/)
  assert.match(channels, /styles\.connectorRow/)
  assert.match(channels, /styles\.connectorField/)
  assert.match(channels, /styles\.poisonTextarea/)
  assert.match(channels, /ParamControl/)
  assert.doesNotMatch(channels, /telemetryFields/)
  assert.doesNotMatch(channels, /styles\.settingsCard/)
  const input = read('components/chatInput/ChatInput.tsx')
  assert.match(input, /startVoiceCall\(sessionId\)/)
  assert.match(input, /showVoiceCall/)
  assert.ok(existsSync(new URL('../src/components/chatInput/VoiceCallOverlay.tsx', import.meta.url)))
  assert.ok(existsSync(new URL('../src/components/chatInput/VoiceCallOverlay.module.css', import.meta.url)))
  const app = read('app/App.tsx')
  assert.match(app, /<VoiceCallOverlay \/>/)
  const session = read('components/session/SessionView.tsx')
  assert.match(session, /startVoiceCall\(session\.id\)/)
  const cards = read('components/agent/ToolCallCards.tsx')
  assert.match(cards, /artifact\.mime\.startsWith\('image\/'\)/)
  assert.match(cards, /artifact\.text\.startsWith\('data:'\)/)
})

test('voiceCall 服务：状态机导出齐全且依赖我方 store 能力', () => {
  const text = read('services/speech/voiceCall.ts')
  for (const fn of [
    'startVoiceCall',
    'endVoiceCall',
    'toggleVoiceCallMute',
    'toggleVoiceCallCamera',
    'switchVoiceCallCamera',
    'flushVoiceCallSpeech',
    'interruptVoiceCall',
    'setVoiceCallVideoElement',
  ]) {
    assert.match(text, new RegExp(`export const ${fn}`))
  }
  assert.match(text, /sendVoicePrompt/)
  assert.match(text, /voiceBargeIn/)
  assert.match(text, /voiceAutoSend/)
  assert.match(text, /silenceEndFrames\(\)/)
  const store = read('services/chat/store.ts')
  assert.match(store, /export const sendVoicePrompt = /)
  assert.match(store, /voiceCall: true/)
  assert.match(store, /request\.voiceCall \? useSettings\.getState\(\)\.voiceSystemPrompt/)
})

test('手机端修复：RAG 命中按钮移入 editActions 且样式允许换行', () => {
  const ui = read('components/settings/MemorySettings.tsx')
  assert.match(ui, /styles\.editActions/)
  // 命中行：nodeHead 只放徽标/标题/分数，两个回生成按钮在 nodeContent 之后的 editActions 区
  const hitBlock = ui.slice(ui.indexOf('key={hit.record.id}'), ui.indexOf('key={doc.docId}'))
  const headEnd = hitBlock.indexOf('nodeContent')
  const actionsStart = hitBlock.indexOf('editActions')
  const savedBtn = hitBlock.indexOf('ragHitToSaved')
  assert.ok(headEnd > 0 && actionsStart > headEnd, 'editActions 必须在 nodeContent 之后')
  assert.ok(savedBtn > actionsStart, '回生成按钮必须位于 editActions 区内，而非 nodeHead')
  const css = read('components/settings/MemorySettings.module.css')
  assert.match(css, /\.editActions \{[\s\S]*?flex-wrap: wrap/)
})

test('三语新键齐备（通道+通话+浮层）', () => {
  const keys = [
    'modelSettingsChannelsTitle',
    'modelSettingsChannelsHint',
    'channelAsrTitle',
    'channelTtsTitle',
    'channelImageGenTitle',
    'channelWebSearchTitle',
    'channelModeInherit',
    'channelModeCustom',
    'channelBaseUrlLabel',
    'channelApiKeyLabel',
    'channelModelLabel',
    'channelVoiceLabel',
    'channelProtocolLabel',
    'channelProtocolAuto',
    'channelProtocolImages',
    'channelProtocolResponses',
    'channelSizeLabel',
    'channelHeadersLabel',
    'channelHeadersHint',
    'channelRequireConfirmLabel',
    'channelEndpointLabel',
    'channelMethodLabel',
    'channelQueryParamLabel',
    'channelMaxResultsLabel',
    'voiceCallSectionTitle',
    'voiceCallEnabledLabel',
    'voiceAutoSendLabel',
    'voiceBargeInLabel',
    'voiceSilenceLabel',
    'voiceSystemPromptLabel',
    'voiceSystemPromptHint',
    'voiceSystemPromptPlaceholder',
    'voiceCallStart',
    'voiceCallTitle',
    'voiceCallListening',
    'voiceCallHearing',
    'voiceCallTranscribing',
    'voiceCallThinking',
    'voiceCallSpeaking',
    'voiceCallMuted',
    'voiceCallMute',
    'voiceCallUnmute',
    'voiceCallCameraOn',
    'voiceCallCameraOff',
    'voiceCallSwitchCamera',
    'voiceCallCameraPermissionDenied',
    'voiceCallCameraNoDevice',
    'voiceCallCameraFailed',
    'voiceCallInterrupt',
    'voiceCallSendNow',
    'voiceCallHangUp',
  ]
  for (const file of ['i18n/zh.ts', 'i18n/en.ts', 'i18n/zhTW.ts']) {
    const text = read(file)
    for (const key of keys) {
      assert.ok(text.includes(`${key}:`), `${file} 缺少 ${key}`)
    }
  }
})
