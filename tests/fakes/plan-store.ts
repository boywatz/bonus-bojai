import {
  MAX_PLANS,
  validateDraft,
  validatePlan,
  type CommitCommand,
  type Draft,
  type DraftRef,
  type DraftVersion,
  type Plan,
  type PlanStore,
  type StoreError,
  type StoreResult,
} from '../../packages/core/src/index.js'
import type { StoreHarness } from '../contracts/plan-store.contract.js'

const done = <T>(value: T): StoreResult<T> => ({ ok: true, value })
const fail = (error: StoreError): StoreResult<never> => ({ ok: false, error })
const conflict = () => fail({ kind: 'conflict' })
const same = (draft: Draft, version: DraftVersion) =>
  draft.draftId === version.draftId && draft.draftRevision === version.draftRevision

/** In-memory PlanStore. Each method body runs without awaiting, so writes are atomic. */
export function memoryStore(): StoreHarness {
  const plans = new Map<string, unknown>()
  const drafts = new Map<string, unknown>()
  let failure: 'quota' | 'unavailable' | null = null

  function blocked(): StoreResult<never> | null {
    const kind = failure
    failure = null
    return kind ? fail({ kind }) : null
  }
  function readPlan(id: string): StoreResult<Plan | null> {
    if (!plans.has(id)) return done(null)
    const checked = validatePlan(plans.get(id))
    return checked.ok ? done(checked.value) : fail({ kind: 'invalid', issues: checked.issues })
  }
  function readSlot(slot: string): StoreResult<Draft | null> {
    if (!drafts.has(slot)) return done(null)
    const checked = validateDraft(drafts.get(slot))
    return checked.ok ? done(checked.value) : fail({ kind: 'invalid', issues: checked.issues })
  }

  const store: PlanStore = {
    async list() {
      const readable: Plan[] = []
      const unreadable: string[] = []
      for (const id of plans.keys()) {
        const result = readPlan(id)
        if (result.ok && result.value) readable.push(result.value)
        else unreadable.push(id)
      }
      readable.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id))
      return done({ plans: readable, unreadable })
    },
    async load(id) {
      return readPlan(id)
    },
    async readDraft(slot) {
      return readSlot(slot)
    },
    async writeDraft(input, expected) {
      const checked = validateDraft(input)
      if (!checked.ok) return fail({ kind: 'invalid', issues: checked.issues })
      const draft = checked.value
      const stored = readSlot(draft.slot)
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
        const base = readPlan(draft.slot)
        if (!base.ok) return base
        if (base.value?.revision !== draft.baseRevision) return conflict()
      }
      const stop = blocked()
      if (stop) return stop
      drafts.set(draft.slot, draft)
      return done(null)
    },
    async commit(command: CommitCommand) {
      const { expectedRevision, draft: ref } = command
      const checked = validatePlan({
        ...command.plan,
        schemaVersion: 1,
        revision: (expectedRevision ?? 0) + 1,
        updatedAt: command.updatedAt,
      })
      if (!checked.ok) return fail({ kind: 'invalid', issues: checked.issues })
      const plan = checked.value
      const slot = expectedRevision === null ? 'new' : plan.id
      if (ref && ref.slot !== slot)
        return fail({ kind: 'invalid', issues: [{ path: '$.draft.slot', code: 'invariant' }] })

      const existing = readPlan(plan.id)
      if (!existing.ok) return existing
      if ((existing.value?.revision ?? null) !== expectedRevision) return conflict()
      if (expectedRevision === null && plans.size >= MAX_PLANS) return fail({ kind: 'limit' })

      const stored = readSlot(slot)
      // A damaged draft in the shared slot must not block saving a new plan.
      if (!stored.ok && slot !== 'new') return stored
      const current = stored.ok ? stored.value : null
      const matches = current !== null && ref !== null && same(current, ref)
      if (current !== null && !matches) {
        // Another version of this draft, or another tab's edit of an existing plan.
        if (slot !== 'new' || current.draftId === ref?.draftId) return conflict()
      }
      const stop = blocked()
      if (stop) return stop
      plans.set(plan.id, plan)
      if (matches) drafts.delete(slot)
      return done(structuredClone(plan))
    },
    async discardDraft(ref: DraftRef) {
      const stored = readSlot(ref.slot)
      if (!stored.ok) return stored
      if (stored.value === null) return done(null)
      if (!same(stored.value, ref)) return conflict()
      const stop = blocked()
      if (stop) return stop
      drafts.delete(ref.slot)
      return done(null)
    },
    async deletePlan(id, expectedRevision) {
      const existing = readPlan(id)
      if (!existing.ok) return existing
      if (existing.value?.revision !== expectedRevision) return conflict()
      const stop = blocked()
      if (stop) return stop
      plans.delete(id)
      drafts.delete(id)
      return done(null)
    },
    async deleteUnreadablePlan(id) {
      if (!plans.has(id)) return done(null)
      if (readPlan(id).ok) return conflict()
      const stop = blocked()
      if (stop) return stop
      plans.delete(id)
      drafts.delete(id)
      return done(null)
    },
    async discardUnreadableDraft(slot) {
      if (!drafts.has(slot)) return done(null)
      if (readSlot(slot).ok) return conflict()
      const stop = blocked()
      if (stop) return stop
      drafts.delete(slot)
      return done(null)
    },
  }

  return {
    store,
    // Every operation reads the shared maps, so another tab sees the same object.
    openPeer: () => store,
    async seedRawPlan(id, record) {
      plans.set(id, structuredClone(record))
    },
    async seedRawDraft(slot, record) {
      drafts.set(slot, structuredClone(record))
    },
    failNextWrite(kind) {
      failure = kind
    },
  }
}
