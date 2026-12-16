import { ApiError, request } from './client.js'
import { joinApiPath, parseCustomHeaders } from './channelUrl.js'
import { readServerSentEvents } from './sse.js'

/**
 * 自定义生图通道（2.7.68 移植自 DeepChat api/openai.ts 生图段）：
 * - protocol 'images'：/v1/images/generations（带参考图走 /v1/images/edits multipart）
 * - protocol 'responses'：/v1/responses + image_generation 工具（流式，含 partial 帧兜底）
 * - protocol 'auto'：先 images，协议/HTTP 类失败自动回退 responses（反之亦然由 preferResponses 决定）
 * 返回 blob 而非 URL：统一走既有附件上传/产物管线，不落远端临时链接。
 */

export type GeneratedImageResult = {
  blob: Blob
  mimeType: string
  revisedPrompt?: string
}

export type ReferenceImageInput = {
  blob: Blob
  name: string
  mimeType: string
}

export type ImageGenProtocol = 'auto' | 'images' | 'responses'

const base64ToBlob = (b64: string, mimeType: string): Blob => {
  const binary = atob(b64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return new Blob([bytes], { type: mimeType })
}

export const blobToDataUrl = async (blob: Blob): Promise<string> => {
  const buffer = await blob.arrayBuffer()
  const bytes = new Uint8Array(buffer)
  let binary = ''
  const CHUNK = 0x8000
  for (let offset = 0; offset < bytes.length; offset += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + CHUNK))
  }
  return `data:${blob.type || 'image/png'};base64,${btoa(binary)}`
}

const buildAuthHeaders = (apiKey: string, customHeadersRaw = ''): Record<string, string> => ({
  'Content-Type': 'application/json',
  ...parseCustomHeaders(customHeadersRaw),
  ...(apiKey.trim() ? { Authorization: `Bearer ${apiKey.trim()}` } : {}),
})

const imageFromStringOrUrl = async (
  raw: string,
  revisedPrompt: string | undefined,
  signal?: AbortSignal
): Promise<GeneratedImageResult> => {
  if (raw.startsWith('data:')) {
    const match = /^data:([^;]+);base64,(.+)$/.exec(raw)
    if (match) {
      return { blob: base64ToBlob(match[2], match[1]), mimeType: match[1], revisedPrompt }
    }
  }
  if (/^https?:\/\//i.test(raw)) {
    const imgResponse = await request(raw, { method: 'GET', signal })
    const blob = await imgResponse.blob()
    return { blob, mimeType: blob.type || 'image/png', revisedPrompt }
  }
  const mimeType = 'image/png'
  return { blob: base64ToBlob(raw, mimeType), mimeType, revisedPrompt }
}

/** 从 Responses API 载荷里捞图：image_generation_call.result、message 内 markdown 图 */
const extractImageFromResponsesPayload = async (
  payload: unknown,
  signal?: AbortSignal
): Promise<GeneratedImageResult | null> => {
  if (typeof payload !== 'object' || payload === null) {
    return null
  }
  const record = payload as Record<string, unknown>
  const output = Array.isArray(record.output) ? record.output : []
  for (const item of output) {
    if (typeof item !== 'object' || item === null) {
      continue
    }
    const entry = item as Record<string, unknown>
    if (
      entry.type === 'image_generation_call' &&
      typeof entry.result === 'string' &&
      entry.result
    ) {
      const revised = typeof entry.revised_prompt === 'string' ? entry.revised_prompt : undefined
      return imageFromStringOrUrl(entry.result, revised, signal)
    }
    if (entry.type === 'message' && Array.isArray(entry.content)) {
      for (const part of entry.content) {
        if (typeof part !== 'object' || part === null) {
          continue
        }
        const partObj = part as Record<string, unknown>
        if (typeof partObj.text === 'string') {
          const mdImg = /!\[[^\]]*\]\(([^)]+)\)/.exec(partObj.text)
          if (mdImg?.[1]) {
            return imageFromStringOrUrl(mdImg[1], undefined, signal)
          }
        }
      }
    }
  }
  return null
}

type GenParams = {
  baseUrl: string
  apiKey: string
  model: string
  prompt: string
  normalizedSize?: string
  customHeadersRaw: string
  referenceImages: ReferenceImageInput[]
  signal?: AbortSignal
}

const generateViaResponses = async ({
  baseUrl,
  apiKey,
  model,
  prompt,
  normalizedSize,
  customHeadersRaw,
  referenceImages,
  signal,
}: GenParams): Promise<GeneratedImageResult> => {
  const url = joinApiPath(baseUrl, '/responses')
  let input: unknown = prompt
  if (referenceImages.length > 0) {
    const parts: (
      | { type: 'input_text'; text: string }
      | { type: 'input_image'; image_url: string }
    )[] = [{ type: 'input_text', text: prompt }]
    for (const img of referenceImages) {
      parts.push({ type: 'input_image', image_url: await blobToDataUrl(img.blob) })
    }
    input = [{ role: 'user', content: parts }]
  }
  const response = await request(url, {
    method: 'POST',
    headers: buildAuthHeaders(apiKey, customHeadersRaw),
    body: JSON.stringify({
      model,
      input,
      store: false,
      stream: true,
      tools: [{ type: 'image_generation', ...(normalizedSize ? { size: normalizedSize } : {}) }],
    }),
    signal,
  })
  const contentType = (response.headers.get('Content-Type') ?? '').toLowerCase()
  if (contentType.includes('text/event-stream') && response.body) {
    let lastPartial = ''
    let textAccum = ''
    for await (const { event: eventName, data } of readServerSentEvents(response.body, signal)) {
      const trimmed = data.trim()
      if (!trimmed || trimmed === '[DONE]') {
        continue
      }
      let chunk: unknown
      try {
        chunk = JSON.parse(trimmed)
      } catch {
        continue
      }
      if (typeof chunk !== 'object' || chunk === null) {
        continue
      }
      const obj = chunk as Record<string, unknown>
      const type = typeof obj.type === 'string' ? obj.type : eventName
      if (type === 'error' || type === 'response.failed') {
        const errObj =
          (obj.error as Record<string, unknown> | undefined) ??
          ((obj.response as Record<string, unknown> | undefined)?.error as
            | Record<string, unknown>
            | undefined)
        throw new ApiError(
          'stream',
          typeof errObj?.message === 'string' ? errObj.message : 'Image generation failed'
        )
      }
      if (
        type === 'response.image_generation_call.partial_image' &&
        typeof obj.partial_image_b64 === 'string' &&
        obj.partial_image_b64
      ) {
        lastPartial = obj.partial_image_b64
      }
      if (type === 'response.output_text.delta' && typeof obj.delta === 'string') {
        textAccum += obj.delta
      }
      if (type === 'response.output_item.done') {
        const found = await extractImageFromResponsesPayload({ output: [obj.item] }, signal)
        if (found) {
          return found
        }
      }
      if (type === 'response.completed') {
        const found = await extractImageFromResponsesPayload(obj.response, signal)
        if (found) {
          return found
        }
      }
    }
    if (lastPartial) {
      return imageFromStringOrUrl(lastPartial, undefined, signal)
    }
    const mdImg = /!\[[^\]]*\]\(([^)]+)\)/.exec(textAccum)
    if (mdImg?.[1]) {
      return imageFromStringOrUrl(mdImg[1], undefined, signal)
    }
    throw new ApiError('protocol', 'No image returned from Responses API')
  }
  const json: unknown = await response.json()
  const extracted = await extractImageFromResponsesPayload(json, signal)
  if (extracted) {
    return extracted
  }
  throw new ApiError('protocol', 'No image returned from Responses API')
}

const generateViaImages = async ({
  baseUrl,
  apiKey,
  model,
  prompt,
  normalizedSize,
  customHeadersRaw,
  referenceImages,
  signal,
}: GenParams): Promise<GeneratedImageResult> => {
  let response: Response
  if (referenceImages.length > 0) {
    // 图生图：multipart /images/edits（OpenAI 兼容），字段名 image 逐个追加
    const url = joinApiPath(baseUrl, '/images/edits')
    const form = new FormData()
    form.append('model', model)
    form.append('prompt', prompt)
    if (normalizedSize) {
      form.append('size', normalizedSize)
    }
    for (const img of referenceImages) {
      form.append('image', img.blob, img.name || 'reference.png')
    }
    response = await request(url, {
      method: 'POST',
      headers: {
        ...parseCustomHeaders(customHeadersRaw),
        ...(apiKey.trim() ? { Authorization: `Bearer ${apiKey.trim()}` } : {}),
      },
      body: form,
      signal,
    })
  } else {
    const url = joinApiPath(baseUrl, '/images/generations')
    response = await request(url, {
      method: 'POST',
      headers: buildAuthHeaders(apiKey, customHeadersRaw),
      body: JSON.stringify({
        model,
        prompt,
        n: 1,
        ...(normalizedSize ? { size: normalizedSize } : {}),
      }),
      signal,
    })
  }
  const json: unknown = await response.json()
  if (typeof json !== 'object' || json === null) {
    throw new ApiError('protocol', 'Invalid image generation response')
  }
  const data = (json as { data?: unknown }).data
  const item = Array.isArray(data) ? (data[0] as Record<string, unknown> | undefined) : undefined
  if (!item) {
    throw new ApiError('protocol', 'No image returned')
  }
  const revisedPrompt = typeof item.revised_prompt === 'string' ? item.revised_prompt : undefined
  if (typeof item.b64_json === 'string' && item.b64_json) {
    return imageFromStringOrUrl(item.b64_json, revisedPrompt, signal)
  }
  if (typeof item.url === 'string' && item.url) {
    return imageFromStringOrUrl(item.url, revisedPrompt, signal)
  }
  throw new ApiError('protocol', 'Unsupported image response format')
}

const shouldFallbackProtocol = (error: unknown): boolean =>
  error instanceof ApiError &&
  (error.kind === 'protocol' ||
    (error.kind === 'http' &&
      error.status !== undefined &&
      [400, 404, 405, 422, 501].includes(error.status)))

/** 生图主入口：auto 时先 /images/generations，协议类失败自动回退 /responses */
export const generateImage = async ({
  baseUrl,
  apiKey,
  model,
  prompt,
  size,
  protocol = 'auto',
  preferResponses = false,
  customHeadersRaw = '',
  referenceImages = [],
  signal,
}: {
  baseUrl: string
  apiKey: string
  model: string
  prompt: string
  size?: string
  protocol?: ImageGenProtocol
  preferResponses?: boolean
  customHeadersRaw?: string
  referenceImages?: ReferenceImageInput[]
  signal?: AbortSignal
}): Promise<GeneratedImageResult> => {
  const normalizedSize =
    size && size.trim() && size.trim().toLowerCase() !== 'auto' ? size.trim() : undefined
  const params = {
    baseUrl,
    apiKey,
    model,
    prompt,
    normalizedSize,
    customHeadersRaw,
    referenceImages,
    signal,
  }
  if (protocol === 'responses') {
    return generateViaResponses(params)
  }
  if (protocol === 'images') {
    return generateViaImages(params)
  }
  const primary = preferResponses ? generateViaResponses : generateViaImages
  const fallback = preferResponses ? generateViaImages : generateViaResponses
  try {
    return await primary(params)
  } catch (error) {
    if (signal?.aborted || !shouldFallbackProtocol(error)) {
      throw error
    }
    return fallback(params)
  }
}
