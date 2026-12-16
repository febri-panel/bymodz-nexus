import { streamProviderMessage } from './providerStream.js'
import { useSettings } from '../settings.js'
import { resizeUploadImage } from '../../utils/resizeUploadImage.js'
import { withRequestTimeout } from '../../utils/withRequestTimeout.js'
import { readMessageEvent } from './parseEvent.js'
import { readServerSentEvents } from './sse.js'
import { executeCustomWebSearch, type CustomWebSearchConfig } from './webSearch.js'
import type {
  BetaChatCompletionRequest,
  BetaCompletionRequest,
  BetaStreamEvent,
  CreateMessageRequest,
  FileObject,
  FilePurpose,
  MessageStreamEvent,
  MessageUsage,
  StopReason,
  WebSearchResult,
} from './types.js'

/** 构建期 API 地址，默认 https://api.deepseek.com；本地开发支持开发服务器代理 */
export {
  API_ORIGIN,
  ApiError,
  apiReferrerPolicy,
  request,
  requireOfficialProvider,
} from './transport.js'
export type { ApiErrorKind } from './transport.js'
import {
  API_ORIGIN,
  ApiError,
  request,
  readErrorResponse,
  requireOfficialProvider,
} from './transport.js'
/** Anthropic 兼容接口的前缀 */
const ANTHROPIC_BASE_URL = `${API_ORIGIN}/anthropic/v1`
/** 引用 Files API 上传的图片、调用 Anthropic 兼容 Files API 时必须携带 */
const FILES_BETA = 'files-api-2025-04-14'

const isErrorBody = (value: unknown): value is { error: { message: string } } =>
  typeof value === 'object' &&
  value !== null &&
  'error' in value &&
  typeof (value as { error?: { message?: unknown } }).error?.message === 'string'

const anthropicHeaders = (apiKey: string, beta: boolean): Record<string, string> => ({
  // DeepSeek 兼容接口的鉴权方式，也可使用 Authorization: Bearer。
  'x-api-key': apiKey,
  // Files API 和通过 file_id 引用图片时必传；纯文本聊天无需携带。
  ...(beta ? { 'anthropic-beta': FILES_BETA } : {}),
})

/** 用 GET /models 校验 API Key（不产生费用） */
export const verifyApiKey = async (apiKey: string, signal?: AbortSignal): Promise<void> => {
  await withRequestTimeout(signal, 30_000, async (requestSignal) => {
    await request(`${API_ORIGIN}/models`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: requestSignal,
    })
  })
}

/**
 * POST /anthropic/v1/files 上传附件（不设过期时间，会话里的历史附件一直可用）。
 * purpose 为 null 时不传该字段（图片）；purpose 必须排在 file 之前。
 */
export const uploadFile = async (
  apiKey: string,
  file: File,
  purpose: FilePurpose | null,
  signal?: AbortSignal
): Promise<FileObject> => {
  requireOfficialProvider(apiKey)
  const form = new FormData()
  if (purpose) {
    form.append('purpose', purpose)
  }
  form.append('file', purpose === null ? await resizeUploadImage(file, signal) : file)
  const response = await request(`${ANTHROPIC_BASE_URL}/files`, {
    method: 'POST',
    headers: anthropicHeaders(apiKey, true),
    body: form,
    signal,
  })
  return (await response.json()) as FileObject
}

/** DELETE /anthropic/v1/files/{file_id} */
export const deleteFile = async (apiKey: string, fileId: string): Promise<void> => {
  requireOfficialProvider(apiKey)
  await request(`${ANTHROPIC_BASE_URL}/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers: anthropicHeaders(apiKey, true),
  })
}

const hasFile = (body: CreateMessageRequest) =>
  body.messages.some(
    (message) =>
      typeof message.content !== 'string' &&
      message.content.some((block) => block.type === 'image' || block.type === 'document')
  )

/**
 * POST /anthropic/v1/messages（stream: true），逐个产出流式事件，收到 message_stop 时结束。
 * ping、保活注释与无法解析的内容不产出；中止请求时抛出 signal 的 AbortError。
 * 2.7.68 移植 DeepChat：传入 customWebSearch（用户配置的联网搜索通道）时，
 * 在原生 Anthropic 协议下自动注册 web_search 客户端工具并跑多轮 tool_use 自主搜索，
 * 搜索动作以 server_tool_use + web_search_tool_result 事件呈现，界面与原生搜索同一套渲染。
 */
export async function* streamMessage(
  apiKey: string,
  body: CreateMessageRequest,
  signal: AbortSignal,
  customWebSearch?: CustomWebSearchConfig
): AsyncGenerator<MessageStreamEvent> {
  const state = useSettings.getState()
  if (apiKey !== state.apiKey) {
    throw new ApiError('protocol', 'Provider or credential changed; retry the request')
  }
  if (state.apiProvider === 'other') {
    if (apiKey !== state.otherApiKey) {
      throw new ApiError('protocol', 'Provider changed; retry the request')
    }
    yield* streamProviderMessage({ ...state.providerConfig }, apiKey, body, signal)
    return
  }
  if (customWebSearch?.endpoint.trim()) {
    yield* streamMessageWithCustomSearch(apiKey, body, signal, customWebSearch)
    return
  }
  const response = await request(`${ANTHROPIC_BASE_URL}/messages`, {
    method: 'POST',
    headers: {
      ...anthropicHeaders(apiKey, hasFile(body)),
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    },
    body: JSON.stringify({ ...body, stream: true }),
    signal,
  })
  const contentType = response.headers.get('Content-Type') ?? ''
  if (!response.body || !contentType.includes('text/event-stream')) {
    throw await readErrorResponse(response, 'protocol', '')
  }
  for await (const { event: eventName, data } of readServerSentEvents(response.body, signal)) {
    let payload: unknown
    try {
      payload = JSON.parse(data)
    } catch {
      if (eventName !== 'error') {
        continue
      }
    }
    if (isErrorBody(payload)) {
      throw new ApiError('stream', payload.error.message)
    }
    if (eventName === 'error') {
      throw new ApiError('stream', data)
    }
    const event = readMessageEvent(payload)
    if (!event) {
      continue
    }
    yield event
    if (event.type === 'message_stop') {
      return
    }
  }
  // 服务端没有提供错误内容时保持为空，不推测断流原因。
  throw new ApiError('interrupted', '')
}

// ---------- Beta：对话前缀续写（/beta/chat/completions）与 FIM 补全（/beta/completions） ----------

/** 自定义搜索最多 4 轮 tool_use，防止模型无限检索烧钱（DeepChat 同值） */
const MAX_ANTHROPIC_SEARCH_ROUNDS = 4

const ANTHROPIC_WEB_SEARCH_TOOL = {
  name: 'web_search',
  description:
    'Search the web for up-to-date facts, news, or documentation. Returns titles, URLs, and snippets.',
  input_schema: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'Concise search query keywords' },
    },
    required: ['query'],
  },
}

/** 从工具入参或半成品 JSON 里捞查询词：query/q/keywords/keyword/search_query 依次尝试 */
const extractAnthropicQuery = (input: Record<string, unknown>, rawJson: string): string => {
  for (const key of ['query', 'q', 'keywords', 'keyword', 'search_query']) {
    if (typeof input[key] === 'string' && input[key].trim()) {
      return input[key].trim()
    }
  }
  if (rawJson.trim()) {
    try {
      const parsed: unknown = JSON.parse(rawJson)
      if (typeof parsed === 'object' && parsed !== null) {
        const obj = parsed as Record<string, unknown>
        for (const key of ['query', 'q', 'keywords', 'keyword', 'search_query']) {
          if (typeof obj[key] === 'string' && obj[key].trim()) {
            return obj[key].trim()
          }
        }
      }
    } catch {
      // 半截 JSON 里再正则捞一次
      const match = /"(?:query|q|keywords|search_query)"\s*:\s*"([^"]{2,200})/.exec(rawJson)
      if (match) {
        return match[1]
      }
    }
  }
  return ''
}

type TrackedBlock =
  | { kind: 'text'; text: string }
  | { kind: 'thinking'; thinking: string; signature: string }
  | {
      kind: 'tool_use'
      id: string
      name: string
      input: Record<string, unknown>
      partialJson: string
    }

/**
 * 自定义搜索多轮循环（2.7.68，DeepChat 同款结构）：每轮把 web_search 工具随请求下发，
 * 流式事件照常透传（tool_use 块除外——由本地代执行），轮末收集 tool_use 调用、
 * 并发执行 executeCustomWebSearch、以 server_tool_use/web_search_tool_result 事件对
 * 呈现给上层渲染，再把 assistant 块与 tool_result 拼回消息数组进入下一轮；
 * 末轮不再带工具强制收敛，收尾补 message_delta + message_stop。
 */
async function* streamMessageWithCustomSearch(
  apiKey: string,
  body: CreateMessageRequest,
  signal: AbortSignal,
  customWebSearch: CustomWebSearchConfig
): AsyncGenerator<MessageStreamEvent> {
  const simpleBody = { ...body }
  delete (simpleBody as { tools?: unknown }).tools
  const baseMessages: unknown[] = [...body.messages]
  const baseTools = body.tools ?? []
  const needFileBeta = hasFile(simpleBody)
  let started = false
  let nextBlockIndex = 0
  let lastStopReason: StopReason = 'end_turn'
  let lastUsage: MessageUsage | undefined
  let lastTitle: string | undefined

  for (let round = 0; round <= MAX_ANTHROPIC_SEARCH_ROUNDS; round += 1) {
    const enableToolThisRound = round < MAX_ANTHROPIC_SEARCH_ROUNDS
    const roundTools = enableToolThisRound ? [...baseTools, ANTHROPIC_WEB_SEARCH_TOOL] : baseTools
    const roundBody = {
      ...simpleBody,
      messages: baseMessages,
      ...(roundTools.length > 0 ? { tools: roundTools } : { tools: undefined }),
      stream: true,
    }
    const response = await request(`${ANTHROPIC_BASE_URL}/messages`, {
      method: 'POST',
      headers: {
        ...anthropicHeaders(apiKey, needFileBeta),
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      },
      body: JSON.stringify(roundBody),
      signal,
    })
    const contentType = response.headers.get('Content-Type') ?? ''
    if (!response.body || !contentType.includes('text/event-stream')) {
      throw await readErrorResponse(response, 'protocol', '')
    }

    const indexMap = new Map<number, number>()
    const rawAssistantBlocks: Record<string, unknown>[] = []
    const pendingBlocks = new Map<number, TrackedBlock>()
    let roundFinished = false
    let roundStopReason: StopReason = 'end_turn'

    for await (const { event: eventName, data } of readServerSentEvents(response.body, signal)) {
      let payload: unknown
      try {
        payload = JSON.parse(data)
      } catch {
        if (eventName !== 'error') {
          continue
        }
      }
      if (isErrorBody(payload)) {
        throw new ApiError('stream', payload.error.message)
      }
      if (eventName === 'error') {
        throw new ApiError('stream', data)
      }
      const event = readMessageEvent(payload)
      if (!event) {
        continue
      }
      if (event.type === 'message_start') {
        if (!started) {
          started = true
          yield event
        }
        if (event.message.usage) {
          lastUsage = event.message.usage
        }
        continue
      }
      if (event.type === 'content_block_start') {
        const block = event.content_block
        if (block.type === 'tool_use') {
          pendingBlocks.set(event.index, {
            kind: 'tool_use',
            id: block.id,
            name: block.name,
            input:
              block.input && typeof block.input === 'object'
                ? (block.input as Record<string, unknown>)
                : {},
            partialJson: '',
          })
          continue
        }
        if (block.type === 'text') {
          pendingBlocks.set(event.index, { kind: 'text', text: block.text })
        } else if (block.type === 'thinking') {
          pendingBlocks.set(event.index, {
            kind: 'thinking',
            thinking: block.thinking,
            signature: block.signature ?? '',
          })
        }
        const outIdx = nextBlockIndex++
        indexMap.set(event.index, outIdx)
        yield { ...event, index: outIdx }
        continue
      }
      if (event.type === 'content_block_delta') {
        const tracked = pendingBlocks.get(event.index)
        if (tracked?.kind === 'tool_use') {
          if (event.delta.type === 'input_json_delta') {
            tracked.partialJson += event.delta.partial_json
          }
          continue
        }
        if (tracked?.kind === 'text' && event.delta.type === 'text_delta') {
          tracked.text += event.delta.text
        } else if (tracked?.kind === 'thinking') {
          if (event.delta.type === 'thinking_delta') {
            tracked.thinking += event.delta.thinking
          } else if (event.delta.type === 'signature_delta') {
            tracked.signature += event.delta.signature
          }
        }
        const outIdx = indexMap.get(event.index)
        if (outIdx !== undefined) {
          yield { ...event, index: outIdx }
        }
        continue
      }
      if (event.type === 'content_block_stop') {
        const tracked = pendingBlocks.get(event.index)
        if (tracked) {
          if (tracked.kind === 'text') {
            rawAssistantBlocks.push({ type: 'text', text: tracked.text })
          } else if (tracked.kind === 'thinking') {
            rawAssistantBlocks.push({
              type: 'thinking',
              thinking: tracked.thinking,
              ...(tracked.signature ? { signature: tracked.signature } : {}),
            })
          } else if (tracked.kind === 'tool_use') {
            let finalInput = tracked.input
            if (tracked.partialJson.trim()) {
              try {
                const parsed: unknown = JSON.parse(tracked.partialJson)
                if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
                  finalInput = parsed as Record<string, unknown>
                }
              } catch {
                // 保留原始 input
              }
            }
            rawAssistantBlocks.push({
              type: 'tool_use',
              id: tracked.id,
              name: tracked.name,
              input: finalInput,
            })
          }
        }
        const outIdx = indexMap.get(event.index)
        if (outIdx !== undefined) {
          yield { type: 'content_block_stop', index: outIdx }
        }
        continue
      }
      if (event.type === 'message_delta') {
        roundStopReason = event.delta.stop_reason
        lastStopReason = event.delta.stop_reason
        if (event.delta.title) {
          lastTitle = event.delta.title
        }
        if (event.usage) {
          lastUsage = event.usage
        }
        continue
      }
      if (event.type === 'message_stop') {
        roundFinished = true
        break
      }
    }

    if (!roundFinished) {
      throw new ApiError('interrupted', '')
    }

    const searchCalls = [...pendingBlocks.values()].filter(
      (item): item is TrackedBlock & { kind: 'tool_use' } =>
        item.kind === 'tool_use' && item.name === 'web_search'
    )
    if (
      roundStopReason !== 'tool_use' ||
      searchCalls.length === 0 ||
      round >= MAX_ANTHROPIC_SEARCH_ROUNDS
    ) {
      break
    }

    const queries = searchCalls
      .map((call) => extractAnthropicQuery(call.input, call.partialJson))
      .filter((query) => query.length > 0)
    const toolUseId = `custom_search_${Date.now()}_${round}`
    const useBlockIndex = nextBlockIndex++
    yield {
      type: 'content_block_start',
      index: useBlockIndex,
      content_block: {
        type: 'server_tool_use',
        id: toolUseId,
        name: 'deepseek_web_search',
        input: { action: 'search', queries: queries.length > 0 ? queries : ['web search'] },
        caller: { type: 'direct' },
        kind: 'deep_search',
      },
    }
    yield { type: 'content_block_stop', index: useBlockIndex }

    const outcomes = await Promise.all(
      searchCalls.map(async (call) => {
        const query = extractAnthropicQuery(call.input, call.partialJson)
        try {
          const res = await executeCustomWebSearch(query, customWebSearch, signal)
          return { call, results: res.results, output: res.toolOutputText, failed: false }
        } catch (error) {
          signal.throwIfAborted()
          const message = error instanceof Error ? error.message : String(error)
          return {
            call,
            results: [] as WebSearchResult[],
            output: `Search error: ${message}`,
            failed: true,
          }
        }
      })
    )

    const mergedResults: WebSearchResult[] = []
    const seenUrls = new Set<string>()
    for (const outcome of outcomes) {
      for (const item of outcome.results) {
        if (item.url && seenUrls.has(item.url)) {
          continue
        }
        if (item.url) {
          seenUrls.add(item.url)
        }
        mergedResults.push(item)
      }
    }
    const allFailed = outcomes.every((item) => item.failed)
    const resultBlockIndex = nextBlockIndex++
    yield {
      type: 'content_block_start',
      index: resultBlockIndex,
      content_block: {
        type: 'web_search_tool_result',
        tool_use_id: toolUseId,
        kind: 'deep_search',
        content:
          mergedResults.length > 0
            ? mergedResults
            : allFailed
              ? [{ type: 'web_search_tool_result_error', error_code: 'unavailable' }]
              : [],
      },
    }
    yield { type: 'content_block_stop', index: resultBlockIndex }

    baseMessages.push(
      { role: 'assistant', content: rawAssistantBlocks },
      {
        role: 'user',
        content: outcomes.map((outcome) => ({
          type: 'tool_result',
          tool_use_id: outcome.call.id,
          content: outcome.output,
          ...(outcome.failed ? { is_error: true } : {}),
        })),
      }
    )
  }

  yield {
    type: 'message_delta',
    delta: {
      stop_reason: lastStopReason === 'tool_use' ? 'end_turn' : lastStopReason,
      stop_sequence: null,
      ...(lastTitle ? { title: lastTitle } : {}),
    },
    ...(lastUsage ? { usage: lastUsage } : {}),
  }
  yield { type: 'message_stop' }
}

export { parseBetaChunk, toMessageUsage } from './beta.js'
import { parseBetaChunk } from './beta.js'

const streamBeta = async function* (
  url: string,
  apiKey: string,
  body: BetaChatCompletionRequest | BetaCompletionRequest,
  signal: AbortSignal
): AsyncGenerator<BetaStreamEvent> {
  requireOfficialProvider(apiKey)
  const response = await request(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    },
    body: JSON.stringify(body),
    signal,
  })
  const contentType = response.headers.get('Content-Type') ?? ''
  if (!response.body || !contentType.includes('text/event-stream')) {
    throw await readErrorResponse(response, 'protocol', '')
  }
  let finished = false
  for await (const { event: eventName, data } of readServerSentEvents(response.body, signal)) {
    if (data === '[DONE]') {
      break
    }
    try {
      const check = JSON.parse(data) as unknown
      if (isErrorBody(check)) {
        throw new ApiError('stream', check.error.message)
      }
    } catch (error) {
      if (error instanceof ApiError) {
        throw error
      }
    }
    if (eventName === 'error') {
      throw new ApiError('stream', data)
    }
    for (const event of parseBetaChunk(data)) {
      if (event.type === 'finish') {
        finished = true
      }
      yield event
    }
  }
  if (!finished) {
    throw new ApiError('interrupted', '')
  }
}

/** POST /beta/chat/completions（stream）；messages 末条须为 assistant + prefix:true */
export const streamBetaChat = (
  apiKey: string,
  body: BetaChatCompletionRequest,
  signal: AbortSignal
): AsyncGenerator<BetaStreamEvent> =>
  streamBeta(`${API_ORIGIN}/beta/chat/completions`, apiKey, body, signal)

/** POST /beta/completions（stream）；prompt/suffix → 中间补全 */
export const streamBetaFim = (
  apiKey: string,
  body: BetaCompletionRequest,
  signal: AbortSignal
): AsyncGenerator<BetaStreamEvent> =>
  streamBeta(`${API_ORIGIN}/beta/completions`, apiKey, body, signal)
