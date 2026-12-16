import { WebWorkerMLCEngine, type InitProgressReport, type LogLevel } from '@mlc-ai/web-llm'
import { localAppConfig } from '../local/engine.js'
import { useSettings } from '../settings.js'
import { hashEmbed, l2Normalize } from './vectors.js'
import { HASH_DIM } from './vectors.js'

/**
 * 嵌入后端链（2.7.67 需求2）：WebGPU 本地语义模型 → 确定性哈希向量，两级回退。
 *
 * - 语义端选 `snowflake-arctic-embed-s`（q0f32，batch4）：web-llm 0.2.87 预置里最小的
 *   embedding 模型，显存 ~240MB、权重按需下载（Cache Storage，二次零流量），走独立
 *   Worker（embedWorker.ts）——聊天引擎的模型常驻显存，索引绝不能把它 reload 掉。
 * - 哈希端见 vectors.ts 说明：APK 的 WebView 没有 WebGPU，浏览器也有 Safari 旧版 /
 *   隐私模式炸库的情况，RAG 工具必须处处可用才有意义，所以降级不是异常路径而是
 *   正式后端；后端标识随块入库，检索按组隔离。
 * - 本模块对 UI 与工具只暴露 embed 语义，不暴露 web-llm 类型，node 测试可整体绕开。
 */

/** 预置 embedding 模型（web-llm model_list 同名记录） */
export const EMBED_MODEL_ID = 'snowflake-arctic-embed-s-q0f32-MLC-b4'
/** arctic-embed-s 输出维度 */
export const EMBED_DIM = 384
/** 单批条数：batch4 的模型批大只会多次 forward，8 条是进度粒度与往返数的平衡 */
const EMBED_BATCH = 8

export type EmbedBackend = 'webgpu' | 'hash'

let enginePromise: Promise<WebWorkerMLCEngine | null> | null = null
/** 本次页面会话内模型加载失败过就不再重试（下载可能耗流量，失败原因多为无 GPU/断网） */
let loadFailed = false

/** WebGPU 语义端在当前环境是否值得尝试（设置开 + 有 gpu + 有 Worker） */
export const semanticWanted = (): boolean => {
  if (!useSettings.getState().ragSemantic) {
    return false
  }
  return semanticPossible()
}

/** 环境是否具备跑 WebGPU 语义端的条件（不看用户开关，设置页展示用） */
export const semanticPossible = (): boolean => {
  if (typeof navigator === 'undefined' || typeof Worker === 'undefined') {
    return false
  }
  return (navigator as Navigator & { gpu?: unknown }).gpu !== undefined
}

const getEngine = async (
  onProgress?: (ratio: number, text: string) => void
): Promise<WebWorkerMLCEngine | null> => {
  if (!semanticWanted() || loadFailed) {
    return null
  }
  if (enginePromise) {
    return enginePromise
  }
  enginePromise = (async () => {
    try {
      const worker = new Worker(new URL('./embedWorker.ts', import.meta.url), {
        type: 'module',
      })
      const engine = new WebWorkerMLCEngine(worker, {
        appConfig: localAppConfig(),
        logLevel: 'WARN' as LogLevel,
      })
      engine.setInitProgressCallback((report: InitProgressReport) => {
        onProgress?.(report.progress, report.text)
      })
      await engine.reload(EMBED_MODEL_ID)
      return engine
    } catch {
      loadFailed = true
      enginePromise = null
      return null
    }
  })()
  return enginePromise
}

/** 卸载嵌入引擎（设置关闭语义端 / 测试收尾），返回是否有实例被释放 */
export const disposeEmbedEngine = (): boolean => {
  const held = enginePromise
  enginePromise = null
  loadFailed = false
  if (!held) {
    return false
  }
  void held.then((engine) => engine?.terminate())
  return true
}

/** 重新允许加载：用户手动改开关或点重试时调用 */
export const resetEmbedFailure = (): void => {
  loadFailed = false
}

/** 仅语义端；失败或不可用返回 null，调用方负责回落 */
export async function embedWebgpu(
  texts: readonly string[],
  onProgress?: (done: number, total: number, text: string) => void
): Promise<Float32Array[] | null> {
  const cleaned = texts.map((text) => text.trim()).filter((text) => text !== '')
  if (cleaned.length === 0) {
    return []
  }
  const engine = await getEngine()
  if (!engine) {
    return null
  }
  try {
    const vectors: Float32Array[] = []
    for (let at = 0; at < cleaned.length; at += EMBED_BATCH) {
      const batch = cleaned.slice(at, at + EMBED_BATCH)
      const response = await engine.embeddings.create({
        model: EMBED_MODEL_ID,
        input: batch,
      })
      const ordered = [...response.data].sort((a, b) => a.index - b.index)
      if (ordered.length !== batch.length) {
        throw new Error('embedding batch length mismatch')
      }
      for (const item of ordered) {
        vectors.push(l2Normalize(item.embedding))
      }
      onProgress?.(Math.min(at + EMBED_BATCH, cleaned.length), cleaned.length, '')
    }
    return vectors
  } catch {
    return null
  }
}

/**
 * 统一入口：能语义则语义，不能则哈希。
 * 注意返回的 backend 是「本批实际使用的后端」，调用方把它记进块记录。
 */
export async function embedTexts(
  texts: readonly string[],
  onProgress?: (done: number, total: number, text: string) => void
): Promise<{ backend: EmbedBackend; vectors: Float32Array[]; dim: number }> {
  const semantic = await embedWebgpu(texts, onProgress)
  if (semantic) {
    return { backend: 'webgpu', vectors: semantic, dim: EMBED_DIM }
  }
  const vectors = texts.map((text) => hashEmbed(text, HASH_DIM))
  onProgress?.(texts.length, texts.length, '')
  return { backend: 'hash', vectors, dim: HASH_DIM }
}
