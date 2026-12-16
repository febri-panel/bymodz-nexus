/**
 * RAG 索引持久化（2.7.67 需求2）：IndexedDB 单表 + 无 IDB 环境的内存回退。
 * 不复用 chat/db.ts——那边的 schema 迁移、staging、附件表都与会话语义绑死，
 * RAG 只需要一张可全清的表，独立出来重建/清空互不牵连。
 */

export type RagChunkRecord = {
  /** `${docId}#${chunkIndex}` */
  id: string
  /** 'wsp:<相对路径>' | 'chat:<sessionId>' */
  docId: string
  /** memory = 长期记忆条目与网状节点（2.7.67 耦合）；docId 前缀 mem:/node: 区分 */
  kind: 'workspace' | 'chat' | 'memory'
  /** 文件路径或会话标题，检索结果展示用 */
  title: string
  /** 源文档的 updatedAt，增量重建的比对依据 */
  docUpdatedAt: number
  chunkIndex: number
  text: string
  /** 后端标识：384 维语义 / 256 维哈希，检索按组隔离 */
  backend: 'webgpu' | 'hash'
  dim: number
  /** int8 量化向量（127 定标）的 base64 */
  vec: string
  indexedAt: number
}

const DB_NAME = 'chat-demo-rag'
const DB_VERSION = 2
const STORE = 'chunks'
const META = 'meta'

let dbPromise: Promise<IDBDatabase | null> | null = null
/** 无 indexedDB（node 测试、隐私模式炸库）时的内存表，接口行为与 IDB 完全一致 */
let memoryRows: RagChunkRecord[] | null = null
let memoryMeta = new Map<string, string>()

const openDb = (): Promise<IDBDatabase | null> => {
  if (dbPromise) {
    return dbPromise
  }
  dbPromise = new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null)
      return
    }
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION)
      request.onupgradeneeded = () => {
        const db = request.result
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: 'id' })
        }
        if (!db.objectStoreNames.contains(META)) {
          db.createObjectStore(META, { keyPath: 'key' })
        }
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => resolve(null)
      request.onblocked = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
  return dbPromise
}

const tx = <T>(name: string, mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) =>
  openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        if (!db) {
          reject(new Error('no-idb'))
          return
        }
        const transaction = db.transaction(name, mode)
        const request = run(transaction.objectStore(name))
        request.onsuccess = () => resolve(request.result as T)
        request.onerror = () => reject(request.error ?? new Error('idb-error'))
      })
  )

export async function ragAll(): Promise<RagChunkRecord[]> {
  try {
    return await tx<RagChunkRecord[]>(STORE, 'readonly', (store) => store.getAll() as IDBRequest<RagChunkRecord[]>)
  } catch {
    return [...(memoryRows ?? [])]
  }
}

export async function ragCount(): Promise<number> {
  return (await ragAll()).length
}

export async function ragPut(records: readonly RagChunkRecord[]): Promise<void> {
  if (records.length === 0) {
    return
  }
  try {
    for (const record of records) {
      await tx(STORE, 'readwrite', (store) => store.put(record) as IDBRequest<unknown>)
    }
  } catch {
    memoryRows = memoryRows ?? []
    for (const record of records) {
      const at = memoryRows.findIndex((row) => row.id === record.id)
      if (at >= 0) {
        memoryRows[at] = record
      } else {
        memoryRows.push(record)
      }
    }
  }
}

export async function ragDeleteIds(ids: readonly string[]): Promise<void> {
  if (ids.length === 0) {
    return
  }
  const doomed = new Set(ids)
  try {
    for (const id of ids) {
      await tx(STORE, 'readwrite', (store) => store.delete(id) as IDBRequest<unknown>)
    }
  } catch {
    memoryRows = (memoryRows ?? []).filter((row) => !doomed.has(row.id))
  }
}

export async function ragClear(): Promise<void> {
  try {
    await tx(STORE, 'readwrite', (store) => store.clear() as IDBRequest<unknown>)
    await tx(META, 'readwrite', (store) => store.clear() as IDBRequest<unknown>)
  } catch {
    // 落空也要清
  }
  memoryRows = []
  memoryMeta = new Map()
}

/** 测试钩子：把持久层强制切到内存表 */
export const ragUseMemoryOnly = (): void => {
  dbPromise = Promise.resolve(null)
  memoryRows = memoryRows ?? []
  memoryMeta = new Map()
}

/** meta 表：存构建签名等小字符串（内存回退同样工作） */
export async function metaGet(key: string): Promise<string | null> {
  try {
    const row = await tx<{ value: string } | undefined>(META, 'readonly', (store) =>
      store.get(key) as IDBRequest<{ value: string } | undefined>
    )
    return row?.value ?? null
  } catch {
    return memoryMeta.get(key) ?? null
  }
}

export async function metaSet(key: string, value: string): Promise<void> {
  try {
    await tx(META, 'readwrite', (store) => store.put({ key, value }) as IDBRequest<unknown>)
  } catch {
    memoryMeta.set(key, value)
  }
}
