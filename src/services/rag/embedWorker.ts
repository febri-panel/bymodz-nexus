import { WebWorkerMLCEngineHandler } from '@mlc-ai/web-llm'

/**
 * RAG 嵌入引擎 Worker（2.7.67 需求2）：与 local/worker.ts 同构，但实例独立。
 * 独立的原因是显存只有一个池：聊天模型与 embedding 模型若共用聊天引擎，
 * 每次索引都会把用户的聊天模型 reload 掉，聊天体验直接崩；分成两个 Worker 后
 * 各加载各的，arctic-embed-s 只占 ~240MB 显存，互不驱逐。
 */
let handler: WebWorkerMLCEngineHandler | undefined

self.onmessage = (event: MessageEvent) => {
  if (!handler) {
    handler = new WebWorkerMLCEngineHandler()
  }
  handler.onmessage(event)
}
