/**
 * 向量原语（2.7.67 需求2）：哈希 embedding 回退、int8 量化、余弦 topK。
 * 全部纯函数，node 可测。
 *
 * 为什么有哈希后端：Android WebView 没有 WebGPU，APK 里跑不了本地模型；且语义模型
 * 首次要下载约百 MB 权重。哈希 embedding（字符 bigram / 词特征 FNV 投影 + L2 归一）
 * 是零依赖、零下载、跨设备确定性的「词法语义」，检索质量低于真模型但稳定可用，
 * 让 RAG 工具在所有环境都有意义，而不是只在桌面 Chrome 上有。
 */

export const HASH_DIM = 256

/** 32-bit FNV-1a；决定特征桶与符号 */
export const fnv1a = (input: string): number => {
  let hash = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash >>> 0
}

/** 归一化检索单元：小写、折叠空白、全角转半角（简单映射），只留可见字符 */
export const normalizeForEmbed = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/\s+/g, ' ')
    .trim()

/**
 * 特征集：CJK 走字符 bigram（中文没有空格分词），拉丁词整词 + 词首 3-gram。
 * bigram 对「未登录词/错字」有容忍度，是哈希法嵌入在中文上的经验最优形态。
 */
export const embedFeatures = (text: string): string[] => {
  const normalized = normalizeForEmbed(text)
  const features: string[] = []
  const cjk = /[\u3400-\u9fff\uf900-\ufaff]/
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i]
    if (cjk.test(ch)) {
      if (i + 1 < normalized.length && cjk.test(normalized[i + 1])) {
        features.push(normalized.slice(i, i + 2))
      } else {
        features.push(ch)
      }
    }
  }
  for (const word of normalized.split(/[^a-z0-9_]+/)) {
    if (word.length >= 3) {
      features.push(word)
      features.push(`^${word.slice(0, 3)}`)
    }
  }
  return features
}

/** 哈希 embedding：特征 → 桶（带符号计数），输出 L2 归一化 Float32Array */
export function hashEmbed(text: string, dim = HASH_DIM): Float32Array {
  const vector = new Float32Array(dim)
  for (const feature of embedFeatures(text)) {
    const h = fnv1a(feature)
    const bucket = h % dim
    const sign = (h >>> 31) === 0 ? 1 : -1 // 高位定符号：signed hashing，抗碰撞
    vector[bucket] += sign
  }
  let norm = 0
  for (const value of vector) {
    norm += value * value
  }
  norm = Math.sqrt(norm)
  if (norm > 0) {
    for (let i = 0; i < vector.length; i++) {
      vector[i] /= norm
    }
  }
  return vector
}

/** 任意 embedding 归一化（模型输出同样先归一再量化，检索即点积） */
export const l2Normalize = (values: ArrayLike<number>): Float32Array => {
  const out = new Float32Array(values.length)
  let norm = 0
  for (let i = 0; i < values.length; i++) {
    norm += values[i] * values[i]
  }
  norm = Math.sqrt(norm)
  if (norm > 0) {
    for (let i = 0; i < values.length; i++) {
      out[i] = values[i] / norm
    }
  }
  return out
}

export type Quantized = {
  /** int8 数据（-127..127），按 dim 存 */
  data: Uint8Array
  /** 反量化比例：value = (int8/127) */
  scale: number
}

/**
 * int8 对称量化：单位向量分量都在 [-1,1]，固定 scale=1/127 足够；
 * 384 维 float32 1536B → int8 384B，索引体积降 4 倍，本地库不炸存储。
 */
export function quantize(vector: Float32Array): Quantized {
  const data = new Uint8Array(vector.length)
  for (let i = 0; i < vector.length; i++) {
    const value = Math.max(-1, Math.min(1, vector[i]))
    data[i] = Math.round(value * 127) & 0xff
  }
  return { data, scale: 1 / 127 }
}

export function dequantize(q: Quantized, dim: number): Float32Array {
  const out = new Float32Array(dim)
  for (let i = 0; i < dim && i < q.data.length; i++) {
    // Uint8Array 里存的 -128..127 回读为有符号
    out[i] = ((q.data[i] << 24) >> 24) * q.scale
  }
  return out
}

/** 归一向量的余弦 = 点积；长度不一致取公共前缀（容错维度变更） */
export function cosine(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const n = Math.min(a.length, b.length)
  let dot = 0
  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i]
  }
  return dot
}

export type Scored<T> = { item: T; score: number }

/** 线性 topK（几千块量级毫秒级；WebGPU 检索是下一步优化，不阻塞本版本） */
export function topK<T>(
  query: Float32Array,
  items: readonly T[],
  getVector: (item: T) => ArrayLike<number>,
  k: number,
  minScore = 0
): Scored<T>[] {
  const heap: Scored<T>[] = []
  for (const item of items) {
    const score = cosine(query, getVector(item))
    if (score < minScore) {
      continue
    }
    if (heap.length < k) {
      heap.push({ item, score })
      if (heap.length === k) {
        heap.sort((x, y) => x.score - y.score)
      }
    } else if (score > heap[0].score) {
      heap[0] = { item, score }
      let i = 0
      while (i + 1 < heap.length && heap[i].score > heap[i + 1].score) {
        const j = i + 1
        const tmp = heap[i]
        heap[i] = heap[j]
        heap[j] = tmp
        i = j
      }
    }
  }
  return heap.sort((x, y) => y.score - x.score)
}

/** Float32 ↔ base64（IndexedDB 存字符串，测试可直接断言序列化结果） */
export const encodeVector = (data: Uint8Array): string => {
  let binary = ''
  for (const byte of data) {
    binary += String.fromCharCode(byte)
  }
  return typeof btoa === 'function'
    ? btoa(binary)
    : Buffer.from(data).toString('base64')
}

export const decodeVector = (text: string): Uint8Array => {
  const raw =
    typeof atob === 'function' ? atob(text) : Buffer.from(text, 'base64').toString('binary')
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) {
    out[i] = raw.charCodeAt(i)
  }
  return out
}
