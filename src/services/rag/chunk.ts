/**
 * 文本分块（2.7.67 需求2）：把工作区文件 / 聊天记录切成适合 embedding 的块。
 * 纯函数、无依赖，node 可直接测试。
 *
 * 策略：按行聚合到目标大小（字符数），相邻块保留 overlap 行重叠——重叠取
 * 「能凑出至少一行的最小整行数」，不拦腰截断一行，保证每块语义边界干净。
 * 尺寸上限由模型定：snowflake-arctic-embed-s 的 ctx=512，CJK 约 1 字≈1 token，
 * 所以目标块 400 字符（英文≈80 词，检索粒度正合适；中文≈400 token，留安全余量）。
 */

export type ChunkOptions = {
  /** 目标块大小（字符） */
  size?: number
  /** 相邻块重叠行数下限（至少整行保留） */
  overlapLines?: number
}

export const CHUNK_DEFAULTS = { size: 400, overlapLines: 1, maxChunksPerDoc: 60 } as const

/** 行首 markdown 标题加权前缀用的级别，0 表示非标题行 */
export const headingLevel = (line: string): number => {
  const m = /^(#{1,6})\s/.exec(line.trim())
  return m ? m[1].length : 0
}

export function chunkText(text: string, options: ChunkOptions = {}): string[] {
  const size = Math.max(120, options.size ?? CHUNK_DEFAULTS.size)
  const overlapLines = Math.max(0, options.overlapLines ?? CHUNK_DEFAULTS.overlapLines)
  const normalized = text.replace(/\r\n?/g, '\n')
  if (normalized.trim() === '') {
    return []
  }
  const lines = normalized.split('\n')
  const chunks: string[] = []
  let current: string[] = []
  let currentLen = 0
  let pendingOverlap: string[] = []
  let pendingOverlapLen = 0
  // 超宽行（单行就超过 size，如压缩 JSON / base64）按 size 硬切，切段独立成块
  const pushHard = (line: string) => {
    for (let i = 0; i < line.length; i += size) {
      chunks.push(line.slice(i, i + size))
    }
  }
  for (const rawLine of lines) {
    const line = rawLine
    if (line.length > size) {
      if (current.length) {
        chunks.push(current.join('\n'))
        current = []
        currentLen = 0
      }
      pushHard(line)
      pendingOverlap = []
      pendingOverlapLen = 0
      continue
    }
    if (currentLen + line.length + 1 > size && current.length > 0) {
      chunks.push(current.join('\n'))
      // 新块从前一块尾部若干行开始重叠
      const tail: string[] = []
      let tailLen = 0
      for (let i = current.length - 1; i >= 0 && tail.length < overlapLines; i--) {
        tailLen += current[i].length + 1
        if (tailLen > size / 3) {
          break
        }
        tail.unshift(current[i])
      }
      current = tail
      currentLen = tail.reduce((sum, item) => sum + item.length + 1, 0)
    }
    if (current.length === 0 && pendingOverlapLen > 0) {
      current = pendingOverlap
      currentLen = pendingOverlapLen
      pendingOverlap = []
      pendingOverlapLen = 0
    }
    current.push(line)
    currentLen += line.length + 1
  }
  if (current.length) {
    chunks.push(current.join('\n'))
  }
  return chunks
    .map((chunk) => chunk.trim())
    .filter((chunk) => chunk !== '')
    .slice(0, CHUNK_DEFAULTS.maxChunksPerDoc)
}

/**
 * 聊天一轮压成可索引文本：带角色与序号头，检索结果可读。
 * 头用语言中性格式（索引是长期数据，不随界面语言烘焙中英文）。
 * 空轮（只有附件）跳过；单轮超长由 chunkText 兜底切块。
 */
export const chatRoundText = (
  index: number,
  role: 'user' | 'assistant',
  content: string,
  title?: string
): string => {
  const text = content.trim()
  if (text === '') {
    return ''
  }
  const head = title ? `${title} · ` : ''
  return `${head}round ${index + 1} (${role}):\n${text}`
}
