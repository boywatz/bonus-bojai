import type { DexieOptions, Table } from 'dexie'
import {
  MAX_PLANS,
  SCHEMA_VERSION,
  validateDraft,
  validatePlan,
  type CommitCommand,
  type Draft,
  type DraftVersion,
  type Plan,
  type PlanStore,
  type StoreError,
  type StoreResult,
  type Validation,
} from '@bonus/core'
import { DRAFTS, PLANS, connection } from './database'

const done = <T>(value: T): StoreResult<T> => ({ ok: true, value })
const fail = (error: StoreError): StoreResult<never> => ({ ok: false, error })
const conflict = () => fail({ kind: 'conflict' })
const checked = <T>(result: Validation<T>): StoreResult<T> =>
  result.ok ? done(result.value) : fail({ kind: 'invalid', issues: result.issues })
const same = (draft: Draft, version: DraftVersion) =>
  draft.draftId === version.draftId && draft.draftRevision === version.draftRevision

/** Turns a thrown storage error into the port's kinds. Nothing about it is logged. */
function reason(error: unknown): StoreResult<never> {
  const found = error as { name?: unknown; inner?: { name?: unknown } } | null
  const names = [found?.name, found?.inner?.name]
  if (names.includes('QuotaExceededError')) return fail({ kind: 'quota' })
  if (names.includes('ConstraintError')) return conflict()
  return fail({ kind: 'unavailable' })
}

type Tables = { plans: Table<unknown, string>; drafts: Table<unknown, string> }

async function readPlan({ plans }: Tables, id: string): Promise<StoreResult<Plan | null>> {
  const record = await plans.get(id)
  return record === undefined ? done(null) : checked(validatePlan(record))
}

async function readSlot({ drafts }: Tables, slot: string): Promise<StoreResult<Draft | null>> {
  const record = await drafts.get(slot)
  return record === undefined ? done(null) : checked(validateDraft(record))
}

/** The options exist for tests; the app uses the browser's own storage. */
export function createDexiePlanStore(options: DexieOptions = {}): PlanStore {
  const database = connection(options)

  /** One transaction per operation: it applies completely or not at all. */
  async function transact<T>(
    mode: 'r' | 'rw',
    work: (tables: Tables) => Promise<StoreResult<T>>,
  ): Promise<StoreResult<T>> {
    try {
      const db = await database()
      const tables: Tables = { plans: db.table(PLANS), drafts: db.table(DRAFTS) }
      // Resolves only after the browser has committed.
      return await db.transaction(mode, PLANS, DRAFTS, async () => await work(tables))
    } catch (error) {
      return reason(error)
    }
  }

  return {
    list: () =>
      transact('r', async ({ plans }) => {
        const readable: Plan[] = []
        const unreadable: string[] = []
        await plans.toCollection().each((record, cursor) => {
          const result = validatePlan(record)
          if (result.ok) readable.push(result.value)
          else unreadable.push(String(cursor.primaryKey))
        })
        readable.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id))
        return done({ plans: readable, unreadable })
      }),

    load: (id) => transact('r', (tables) => readPlan(tables, id)),

    readDraft: (slot) => transact('r', (tables) => readSlot(tables, slot)),

    async writeDraft(input, expected) {
      const valid = checked(validateDraft(input))
      if (!valid.ok) return valid
      const draft = valid.value
      return transact('rw', async (tables) => {
        const stored = await readSlot(tables, draft.slot)
        if (!stored.ok) return stored
        const current = stored.value
        const next = expected
          ? current !== null &&
            same(current, expected) &&
            draft.draftId === expected.draftId &&
            draft.draftRevision === expected.draftRevision + 1
          : current === null && draft.draftRevision === 1
        if (!next) return conflict()
        if (draft.slot !== 'new') {
          const base = await readPlan(tables, draft.slot)
          if (!base.ok) return base
          if (base.value?.revision !== draft.baseRevision) return conflict()
        }
        await tables.drafts.put(draft)
        return done(null)
      })
    },

    async commit({ plan: content, updatedAt, expectedRevision, draft: ref }: CommitCommand) {
      const valid = checked(
        validatePlan({
          ...content,
          schemaVersion: SCHEMA_VERSION,
          revision: (expectedRevision ?? 0) + 1,
          updatedAt,
        }),
      )
      if (!valid.ok) return valid
      const plan = valid.value
      const slot = expectedRevision === null ? 'new' : plan.id
      if (ref && ref.slot !== slot)
        return fail({ kind: 'invalid', issues: [{ path: '$.draft.slot', code: 'invariant' }] })

      return transact('rw', async (tables) => {
        const existing = await readPlan(tables, plan.id)
        if (!existing.ok) return existing
        if ((existing.value?.revision ?? null) !== expectedRevision) return conflict()
        if (expectedRevision === null && (await tables.plans.count()) >= MAX_PLANS)
          return fail({ kind: 'limit' })

        const stored = await readSlot(tables, slot)
        // A damaged draft in the shared slot must not block saving a new plan.
        if (!stored.ok && slot !== 'new') return stored
        const current = stored.ok ? stored.value : null
        const matches = current !== null && ref !== null && same(current, ref)
        // Another version of this draft, or another tab's edit of an existing plan.
        if (current !== null && !matches && (slot !== 'new' || current.draftId === ref?.draftId))
          return conflict()

        // add refuses an id that is already taken.
        if (expectedRevision === null) await tables.plans.add(plan)
        else await tables.plans.put(plan)
        if (matches) await tables.drafts.delete(slot)
        return done(plan)
      })
    },

    discardDraft: (ref) =>
      transact('rw', async (tables) => {
        const stored = await readSlot(tables, ref.slot)
        if (!stored.ok) return stored
        if (stored.value === null) return done(null)
        if (!same(stored.value, ref)) return conflict()
        await tables.drafts.delete(ref.slot)
        return done(null)
      }),

    deletePlan: (id, expectedRevision) =>
      transact('rw', async (tables) => {
        const existing = await readPlan(tables, id)
        if (!existing.ok) return existing
        if (existing.value?.revision !== expectedRevision) return conflict()
        await tables.plans.delete(id)
        await tables.drafts.delete(id)
        return done(null)
      }),

    deleteUnreadablePlan: (id) =>
      transact('rw', async (tables) => {
        const record = await tables.plans.get(id)
        if (record === undefined) return done(null)
        if (validatePlan(record).ok) return conflict()
        await tables.plans.delete(id)
        await tables.drafts.delete(id)
        return done(null)
      }),

    discardUnreadableDraft: (slot) =>
      transact('rw', async (tables) => {
        const record = await tables.drafts.get(slot)
        if (record === undefined) return done(null)
        if (validateDraft(record).ok) return conflict()
        await tables.drafts.delete(slot)
        return done(null)
      }),
  }
}
