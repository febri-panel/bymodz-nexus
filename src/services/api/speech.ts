import { ApiError, API_ORIGIN, request, requireOfficialProvider } from './client.js'
import { joinApiPath } from './channelUrl.js'

/**
 * 语音接口：
 * - 默认（DeepSeek）：ASR POST /v1/tools/asr、TTS POST /v1/tools/tts（要求官方 Key）
 * - 自定义通道（2.7.68 移植自 DeepChat）：OpenAI 兼容 POST /audio/transcriptions、/audio/speech
 * 鉴权都用 Authorization: Bearer；通道未填 Key 时回落到主 Key。
 */
const TOOLS_BASE_URL = `${API_ORIGIN}/v1/tools`

export type TtsVoice = 'stella' | 'tide'

/** TTS 输出的裸 PCM 参数：24kHz、单声道、16-bit 小端 */
export const TTS_SAMPLE_RATE = 24000

/** 通道覆盖：来自 settings 的 asrChannel / ttsChannel（mode=custom 时生效） */
export type SpeechChannelOverride = {
  baseUrl: string
  apiKey: string
  model: string
  voice?: string
}

/** 自定义通道判定：填了 baseUrl 或 model 任一即走 OpenAI 兼容路径 */
const useCustomChannel = (custom?: SpeechChannelOverride): boolean =>
  Boolean(custom && (custom.baseUrl.trim() || custom.model.trim()))

/** 语音识别：audio 为 WAV（单声道 16-bit PCM）或 Ogg Opus，时长不超过 120 秒、大小不超过 8 MiB */
export const transcribe = async (
  apiKey: string,
  audio: Blob,
  signal?: AbortSignal,
  custom?: SpeechChannelOverride
): Promise<string> => {
  const form = new FormData()
  form.append('file', audio, 'recording.wav')
  if (custom && useCustomChannel(custom)) {
    if (custom.model.trim()) {
      form.append('model', custom.model.trim())
    }
    const url = joinApiPath(custom.baseUrl, '/audio/transcriptions', API_ORIGIN)
    const key = custom.apiKey.trim() || apiKey
    const response = await request(url, {
      method: 'POST',
      headers: key ? { Authorization: `Bearer ${key}` } : {},
      body: form,
      signal,
    })
    const raw = await response.text()
    let body: unknown
    try {
      body = JSON.parse(raw)
    } catch {
      // 少数服务直接回纯文本转写
      return raw.trim()
    }
    if (
      typeof body === 'object' &&
      body !== null &&
      'text' in body &&
      typeof (body as { text: unknown }).text === 'string'
    ) {
      return (body as { text: string }).text
    }
    throw new ApiError('protocol', raw)
  }
  requireOfficialProvider(apiKey)
  const response = await request(`${TOOLS_BASE_URL}/asr`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
    signal,
  })
  const raw = await response.text()
  let body: unknown
  try {
    body = JSON.parse(raw)
  } catch {
    throw new ApiError('protocol', raw)
  }
  if (
    typeof body !== 'object' ||
    body === null ||
    !('text' in body) ||
    typeof body.text !== 'string'
  ) {
    throw new ApiError('protocol', raw)
  }
  return body.text
}

export type SynthesizeResult = {
  stream: ReadableStream<Uint8Array>
  /** false 表示响应是封装音频（mp3/wav/opus…），播放端需 decodeAudioData */
  isPcm: boolean
}

/** 语音合成：默认返回裸 PCM 字节流；自定义通道兼容 OpenAI /audio/speech（pcm 或封装音频） */
export const synthesize = async (
  apiKey: string,
  text: string,
  voice: TtsVoice,
  signal: AbortSignal,
  custom?: SpeechChannelOverride
): Promise<SynthesizeResult> => {
  if (custom && useCustomChannel(custom)) {
    const url = joinApiPath(custom.baseUrl, '/audio/speech', API_ORIGIN)
    const key = custom.apiKey.trim() || apiKey
    const response = await request(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(key ? { Authorization: `Bearer ${key}` } : {}),
      },
      body: JSON.stringify({
        model: custom.model.trim() || 'tts-1',
        input: text,
        voice: custom.voice?.trim() || 'alloy',
        response_format: 'pcm',
      }),
      signal,
    })
    if (!response.body) {
      throw new ApiError('protocol', await response.text())
    }
    const contentType = (response.headers.get('Content-Type') ?? '').toLowerCase()
    const isEncodedAudio =
      contentType.includes('mpeg') ||
      contentType.includes('mp3') ||
      contentType.includes('wav') ||
      contentType.includes('ogg') ||
      contentType.includes('opus') ||
      contentType.includes('aac') ||
      contentType.includes('flac') ||
      contentType.includes('mp4')
    return { stream: response.body, isPcm: !isEncodedAudio }
  }
  requireOfficialProvider(apiKey)
  const response = await request(`${TOOLS_BASE_URL}/tts`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, voice_id: voice, format: 'pcm', filter_markdown: true }),
    signal,
  })
  if (!response.body) {
    throw new ApiError('protocol', await response.text())
  }
  return { stream: response.body, isPcm: true }
}
