// The real Dexie adapter over an in-memory IndexedDB, with faults injected below Dexie.
import { IDBFactory, IDBKeyRange, IDBObjectStore } from 'fake-indexeddb'
import { createDexiePlanStore } from '../../apps/web/src/adapters/indexeddb/plan-store.js'
import type { StoreHarness } from '../contracts/plan-store.contract.js'

export const DB_NAME = 'bonusbojai'

const settled = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })

/** Opens a raw connection, bypassing the adapter. */
export async function raw<T>(factory: IDBFactory, use: (db: IDBDatabase) => Promise<T> | T) {
  const db = await settled(factory.open(DB_NAME))
  try {
    return await use(db)
  } finally {
    db.close()
  }
}

const put = (factory: IDBFactory, storeName: string, record: unknown) =>
  raw(factory, async (db) => {
    const tx = db.transaction(storeName, 'readwrite')
    await settled(tx.objectStore(storeName).put(record))
  })

const WRITES = ['put', 'add', 'delete'] as const
let restore = () => {}
export const restoreWrites = () => restore()

/** The next record change is applied and then reports a failure, like a full disk. */
function failNextWrite(kind: 'quota' | 'unavailable') {
  const name = kind === 'quota' ? 'QuotaExceededError' : 'UnknownError'
  const prototype = IDBObjectStore.prototype as unknown as Record<
    string,
    (...args: unknown[]) => unknown
  >
  const originals = WRITES.map((method) => [method, prototype[method]!] as const)
  restore = () => originals.forEach(([method, original]) => (prototype[method] = original))
  for (const [method, original] of originals)
    prototype[method] = function (this: unknown, ...args: unknown[]) {
      restore()
      original.apply(this, args)
      throw new DOMException('simulated failure', name)
    }
}

export function dexieHarness(factory = new IDBFactory()): StoreHarness {
  const environment = { indexedDB: factory, IDBKeyRange }
  const store = createDexiePlanStore(environment)
  async function seed(storeName: string, record: unknown) {
    await store.list()
    await put(factory, storeName, record)
  }
  return {
    store,
    openPeer: () => createDexiePlanStore(environment),
    seedRawPlan: (_id, record) => seed('plans', record),
    seedRawDraft: (_slot, record) => seed('drafts', record),
    failNextWrite,
  }
}
