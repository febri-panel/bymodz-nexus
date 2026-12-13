import { create } from 'zustand'

/** 实验台入口状态；后端地址持久化，方便下次直接连接。 */
const ENDPOINT_KEY = 'chat-demo:lab-endpoint'
/** 2.7.64 起默认连云端 Python Worker（easyjailbreak-worker/，MCP Streamable HTTP）。 */
const DEFAULT_ENDPOINT = 'https://easyjailbreak.fur0.com/mcp'
/** 旧版默认值（本地 mcp-server）。 */
const LEGACY_DEFAULT_ENDPOINT = 'http://127.0.0.1:8765/mcp'
/** 旧默认值只迁移一次；之后用户若主动改回本地地址，必须尊重。 */
const MIGRATED_KEY = 'chat-demo:lab-endpoint-v2'

const readEndpoint = (): string => {
  try {
    const stored = localStorage.getItem(ENDPOINT_KEY)
    if (!stored) {
      return DEFAULT_ENDPOINT
    }
    if (stored === LEGACY_DEFAULT_ENDPOINT && !localStorage.getItem(MIGRATED_KEY)) {
      return DEFAULT_ENDPOINT
    }
    return stored
  } catch {
    return DEFAULT_ENDPOINT
  }
}

export const useLab = create<{ open: boolean; endpoint: string }>(() => ({
  open: false,
  endpoint: readEndpoint(),
}))

export const openLab = () => useLab.setState({ open: true })
export const closeLab = () => useLab.setState({ open: false })

/** 供测试核对默认值；运行时逻辑只依赖 DEFAULT_ENDPOINT。 */
export const DEFAULT_ENDPOINT_FOR_TEST = DEFAULT_ENDPOINT

export const setLabEndpoint = (endpoint: string) => {
  try {
    localStorage.setItem(ENDPOINT_KEY, endpoint)
    // 用户主动选过地址：旧默认值迁移完成，以后不再改动
    localStorage.setItem(MIGRATED_KEY, '1')
  } catch {
    // 存储不可用时只改内存
  }
  useLab.setState({ endpoint })
}
