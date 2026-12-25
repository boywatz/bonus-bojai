// Everything the screens may do with plans. They never call the store themselves.
import { MAX_PLANS } from '../domain/plan/schema.js'
import type { Draft, DraftPlan, Plan } from '../domain/plan/types.js'
import { createPlanEditor, draftPlanOf, type PlanEditor, type PlannerDeps } from './plan-editor.js'
import type { DraftRef, PlanList, StoreError, StoreResult } from './ports/plan-store.js'

export { DRAFT_DELAY_MS, type DraftStatus, type PlanEditor } from './plan-editor.js'
export type { PlannerDeps } from './plan-editor.js'

export type PlanOverview = PlanList & {
  /** Plan slots in use, damaged records included. */
  used: number
  limit: number
}
export type OpenedPlan = {
  plan: Plan
  /** Unsaved work from before, to resume or to discard. */
  draft: Draft | null
  /**
   * A draft that cannot be read is in the way. The plan still opens. A draft from a newer
   * version is not damaged, so say so before offering to discard it.
   */
  draftUnreadable: 'damaged' | 'newer-version' | null
}
export type StartResult =
  | { ok: true; value: PlanEditor }
  | { ok: false; error: StoreError | { kind: 'draft-exists'; draft: Draft } }

export type Planner = ReturnType<typeof createPlanner>

function unreadable(draft: StoreResult<Draft | null>): OpenedPlan['draftUnreadable'] {
  if (draft.ok || draft.error.kind !== 'invalid') return null
  const newer = draft.error.issues.some((issue) => issue.code === 'unsupported-version')
  return newer ? 'newer-version' : 'damaged'
}

export function createPlanner(deps: PlannerDeps) {
  const { store, newId } = deps
  const done = <T>(value: T): StoreResult<T> => ({ ok: true, value })

  async function overview(): Promise<StoreResult<PlanOverview>> {
    const listed = await store.list()
    if (!listed.ok) return listed
    const used = listed.value.plans.length + listed.value.unreadable.length
    return done({ ...listed.value, used, limit: MAX_PLANS })
  }

  /**
   * Refuses early so nobody fills in a plan that cannot be saved; save checks again.
   * Storage that cannot be read does not stop work in memory.
   */
  async function start(content: DraftPlan, unsaved: boolean): Promise<StartResult> {
    const listed = await overview()
    if (listed.ok && listed.value.used >= MAX_PLANS) return { ok: false, error: { kind: 'limit' } }
    const waiting = await store.readDraft('new')
    if (waiting.ok && waiting.value)
      return { ok: false, error: { kind: 'draft-exists', draft: waiting.value } }
    if (!waiting.ok && waiting.error.kind === 'invalid') return waiting
    return done(createPlanEditor(deps, { content, saved: null, stored: null, unsaved }))
  }

  return {
    list: overview,

    async open(id: string): Promise<StoreResult<OpenedPlan | null>> {
      const plan = await store.load(id)
      if (!plan.ok) return plan
      if (!plan.value) return done(null)
      const draft = await store.readDraft(id)
      if (!draft.ok && draft.error.kind !== 'invalid') return draft
      return done({
        plan: plan.value,
        draft: draft.ok ? draft.value : null,
        draftUnreadable: unreadable(draft),
      })
    },

    /** The single unsaved new plan or copy, if one is waiting. */
    readNewDraft: () => store.readDraft('new'),

    create(payoutYearBE: number): Promise<StartResult> {
      const blank: DraftPlan = {
        id: newId(),
        name: '',
        payoutYearBE,
        taxRuleId: null,
        includeSalary: false,
        income: { taxChoice: { kind: 'auto' } },
        expenses: [],
      }
      return start(blank, false)
    },

    /** A new plan with the same name and values, and new ids for itself and every row. */
    clone(source: DraftPlan): Promise<StartResult> {
      const copy = draftPlanOf(source)
      return start(
        {
          ...copy,
          id: newId(),
          income: {
            ...copy.income,
            taxChoice: { ...copy.income.taxChoice },
            ...(copy.income.bonus ? { bonus: { ...copy.income.bonus } } : {}),
          },
          expenses: copy.expenses.map((row) => ({ ...row, id: newId() })),
        },
        true,
      )
    },

    /** Edits a saved plan without a draft. An existing draft is left alone. */
    edit: (plan: Plan): PlanEditor =>
      createPlanEditor(deps, {
        content: draftPlanOf(plan),
        saved: plan,
        stored: null,
        unsaved: false,
      }),

    /** Continues a draft that was read from the store. */
    async resume(draft: Draft): Promise<StoreResult<PlanEditor>> {
      let saved: Plan | null = null
      if (draft.slot !== 'new') {
        const plan = await store.load(draft.slot)
        if (!plan.ok) return plan
        if (!plan.value || plan.value.revision !== draft.baseRevision)
          return { ok: false, error: { kind: 'conflict' } }
        saved = plan.value
      }
      const stored = { draftId: draft.draftId, draftRevision: draft.draftRevision }
      return done(createPlanEditor(deps, { content: draft.payload, saved, stored, unsaved: false }))
    },

    discardDraft: (ref: DraftRef) => store.discardDraft(ref),
    deletePlan: (id: string, expectedRevision: number) => store.deletePlan(id, expectedRevision),
    /** Ask the user first: the record cannot be recovered. */
    deleteUnreadablePlan: (id: string) => store.deleteUnreadablePlan(id),
    discardUnreadableDraft: (slot: string) => store.discardUnreadableDraft(slot),
  }
}
