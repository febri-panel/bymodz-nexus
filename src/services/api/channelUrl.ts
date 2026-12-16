/**
 * 服务通道 URL / 请求头助手（2.7.68 移植自 DeepChat api/origin.ts 的纯函数子集）。
 * 通道 baseUrl 允许用户粘贴到 origin、/v1 或具体端点，一律归一后拼端点路径；
 * 独立成文件是为了让 speech/webSearch/imageGen 共用同一把尺，且全部可在 node 直测。
 */

export const normalizeOrigin = (value: string): string => value.trim().replace(/\/+$/, '')

/** 剥离误粘贴在 Base URL 末尾的具体接口路径，便于统一拼接端点 */
export const stripApiEndpointSuffix = (baseUrl: string): string =>
  normalizeOrigin(baseUrl).replace(
    /\/(?:chat\/completions|completions|responses|messages|models|audio\/speech|audio\/transcriptions|images\/generations)(\/)?$/i,
    ''
  )

/**
 * 拼接 OpenAI 兼容端点：base 已带 /vN（或 /v1/openai）后缀则直接接子路径，否则补 /v1。
 * base 为空回落到 fallback（主服务 origin），保证通道字段没填时行为可预期。
 */
export const joinApiPath = (baseUrl: string, v1Subpath: string, fallback = ''): string => {
  const base = stripApiEndpointSuffix(baseUrl) || normalizeOrigin(fallback)
  const sub = v1Subpath.startsWith('/') ? v1Subpath : `/${v1Subpath}`
  if (/\/v\d+(?:beta)?(?:\/openai)?$/i.test(base)) {
    return `${base}${sub}`
  }
  return `${base}/v1${sub}`
}

/** 解析自定义请求头：JSON 对象或每行 Key: Value / Key = Value，坏输入静默跳过 */
export const parseCustomHeaders = (raw: string): Record<string, string> => {
  const text = raw.trim()
  if (!text) {
    return {}
  }
  if (text.startsWith('{')) {
    try {
      const parsed: unknown = JSON.parse(text)
      if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
        const result: Record<string, string> = {}
        for (const [key, value] of Object.entries(parsed)) {
          if (
            key.trim() &&
            (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean')
          ) {
            result[key.trim()] = String(value)
          }
        }
        return result
      }
    } catch {
      // JSON 失败继续按行解析
    }
  }
  const result: Record<string, string> = {}
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*([^:=]+?)\s*[:=]\s*(.+?)\s*$/.exec(line)
    if (match) {
      const key = match[1].replace(/^["']|["']$/g, '').trim()
      const value = match[2]
        .replace(/^["']|["']$/g, '')
        .replace(/,\s*$/, '')
        .trim()
      if (key && value) {
        result[key] = value
      }
    }
  }
  return result
}
