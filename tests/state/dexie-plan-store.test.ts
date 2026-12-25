import { IDBDatabase, IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { createDexiePlanStore } from '../../apps/web/src/adapters/indexeddb/plan-store.js'
import type { PlanStore } from '../../packages/core/src/index.js'
import { planStoreContract } from '../contracts/plan-store.contract.js'
import { NOW, content, newDraft } from '../fakes/fixtures.js'
import { DB_NAME, dexieHarness, raw, restoreWrites } from './dexie-harness.js'

afterEach(() => {
  restoreWrites()
  vi.restoreAllMocks()
})

planStoreContract('Dexie', async () => dexieHarness())

const create = (id: string) => ({
  plan: content(id),
  updatedAt: NOW,
  expectedRevision: null,
  draft: null,
})
const open = (factory: unknown) =>
  createDexiePlanStore({ indexedDB: factory as IDBFactory, IDBKeyRange })

/** Every port operation, to show that none of them rejects or succeeds. */
const everyOperation = (store: PlanStore) => [
  store.list(),
  store.load('plan-a'),
  store.readDraft('new'),
  store.writeDraft(newDraft(), null),
  store.commit(create('plan-a')),
  store.discardDraft({ slot: 'new', draftId: 'draft-a', draftRevision: 1 }),
  store.deletePlan('plan-a', 1),
  store.deleteUnreadablePlan('plan-a'),
  store.discardUnreadableDraft('new'),
]
async function expectUnavailable(store: PlanStore) {
  for (const result of await Promise.all(everyOperation(store)))
    expect(result).toEqual({ ok: false, error: { kind: 'unavailable' } })
}

const upgrade = (factory: IDBFactory, version: number, stores: Record<string, string>) =>
  new Promise<void>((resolve, reject) => {
    const request = factory.open(DB_NAME, version)
    request.onupgradeneeded = () => {
      for (const [name, keyPath] of Object.entries(stores))
        if (!request.result.objectStoreNames.contains(name))
          request.result.createObjectStore(name, { keyPath }).put({ [keyPath]: 'kept' })
    }
    request.onsuccess = () => (request.result.close(), resolve())
    request.onerror = () => reject(request.error)
  })
const shape = (factory: IDBFactory) =>
  raw(factory, (db) => ({ version: db.version, stores: Array.from(db.objectStoreNames) }))

describe('Dexie structure and failures', () => {
  test('creates the two stores of data contract v1', async () => {
    const factory = new IDBFactory()
    expect((await open(factory).list()).ok).toBe(true)
    expect(await shape(factory)).toEqual({ version: 10, stores: ['drafts', 'plans'] })
  })

  test('data stays for the next visit', async () => {
    const factory = new IDBFactory()
    await open(factory).commit(create('plan-a'))
    const loaded = await open(factory).load('plan-a')
    expect(loaded.ok && loaded.value?.name).toBe('แผนทดลอง')
  })

  test('two first visits at once both get a working store', async () => {
    const factory = new IDBFactory()
    const results = await Promise.all([open(factory).list(), open(factory).list()])
    expect(results.map((result) => result.ok)).toEqual([true, true])
  })

  test.each([
    ['a newer structure with other stores', 20, { plans: 'id' }],
    ['a newer structure with the same stores', 20, { plans: 'id', drafts: 'slot' }],
    ['a database at our version that lacks a store', 10, { plans: 'id' }],
  ] as const)('leaves %s untouched and unused', async (_label, version, stores) => {
    const factory = new IDBFactory()
    await upgrade(factory, version, stores)
    const before = await shape(factory)
    await expectUnavailable(open(factory))
    expect(await shape(factory)).toEqual(before)
    const kept = await raw(
      factory,
      (db) =>
        new Promise((resolve) => {
          const request = db.transaction('plans').objectStore('plans').getAllKeys()
          request.onsuccess = () => resolve(request.result)
        }),
    )
    expect(kept).toEqual(['kept'])
  })

  test('lets a newer tab upgrade, then stops using the database', async () => {
    const factory = new IDBFactory()
    const store = open(factory)
    await store.commit(create('plan-a'))
    await upgrade(factory, 20, {})
    await expectUnavailable(store)
    expect(await shape(factory)).toEqual({ version: 20, stores: ['drafts', 'plans'] })
  })

  test('connects again after the database is removed from outside', async () => {
    const factory = new IDBFactory()
    const store = open(factory)
    await store.commit(create('plan-a'))
    await new Promise((resolve) => (factory.deleteDatabase(DB_NAME).onsuccess = resolve))
    expect(await store.list()).toEqual({ ok: true, value: { plans: [], unreadable: [] } })
  })

  test('denied storage reports unavailable for every operation', async () => {
    const denied = {
      open() {
        throw new DOMException('denied', 'SecurityError')
      },
    }
    await expectUnavailable(open(denied))
  })

  test('a failed open is tried again on the next operation', async () => {
    const factory = new IDBFactory()
    vi.spyOn(factory, 'open').mockImplementationOnce(() => {
      throw new DOMException('busy', 'InvalidStateError')
    })
    const store = open(factory)
    expect((await store.list()).ok).toBe(false)
    expect((await store.commit(create('plan-a'))).ok).toBe(true)
  })

  test('a failed first setup changes nothing and can be retried', async () => {
    const factory = new IDBFactory()
    vi.spyOn(IDBDatabase.prototype, 'createObjectStore').mockImplementationOnce(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    const store = open(factory)
    expect(await store.list()).toEqual({ ok: false, error: { kind: 'quota' } })
    expect((await store.commit(create('plan-a'))).ok).toBe(true)
    expect(await shape(factory)).toEqual({ version: 10, stores: ['drafts', 'plans'] })
  })

  // A check and a delete in two transactions would let another tab write in between (W02).
  // The records are damaged where the operation only acts on damaged ones.
  const damaged = { schemaVersion: 2, id: 'plan-a', slot: 'plan-a' }
  test.each([
    ['writeDraft', null, (s: PlanStore) => s.writeDraft(newDraft(), null)],
    ['commit', null, (s: PlanStore) => s.commit(create('plan-b'))],
    [
      'discardDraft',
      null,
      (s: PlanStore) => s.discardDraft({ slot: 'new', draftId: 'draft-a', draftRevision: 1 }),
    ],
    ['deletePlan', null, (s: PlanStore) => s.deletePlan('plan-a', 1)],
    ['deleteUnreadablePlan', 'plans', (s: PlanStore) => s.deleteUnreadablePlan('plan-a')],
    ['discardUnreadableDraft', 'drafts', (s: PlanStore) => s.discardUnreadableDraft('plan-a')],
  ] as const)('%s checks and writes in one transaction', async (_name, damage, operation) => {
    // Installed before connecting, because Dexie binds the method when it opens.
    const spy = vi.spyOn(IDBDatabase.prototype, 'transaction')
    const { store, seedRawPlan, seedRawDraft } = dexieHarness()
    await store.commit(create('plan-a'))
    if (damage === 'plans') await seedRawPlan('plan-a', damaged)
    if (damage === 'drafts') await seedRawDraft('plan-a', damaged)
    spy.mockClear()
    expect((await operation(store)).ok).toBe(true)
    expect(spy.mock.calls.map((call) => call[1])).toEqual(['readwrite'])
  })
})
