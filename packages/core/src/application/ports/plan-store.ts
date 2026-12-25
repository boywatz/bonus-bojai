import type { Draft, DraftSlot, Issue, Plan, PlanContent } from '../../domain/plan/types.js'

export type StoreError =
  | { kind: 'invalid'; issues: Issue[] }
  | { kind: 'conflict' }
  | { kind: 'limit' }
  | { kind: 'quota' }
  | { kind: 'unavailable' }
export type StoreResult<T> = { ok: true; value: T } | { ok: false; error: StoreError }

export type DraftVersion = { draftId: string; draftRevision: number }
export type DraftRef = DraftVersion & { slot: DraftSlot }

export type PlanList = {
  /** Newest first. */
  plans: Plan[]
  /** Records that fail validation. They are kept and still count toward the plan limit. */
  unreadable: string[]
}

export type CommitCommand = {
  plan: PlanContent
  updatedAt: string
  /** Null creates a plan. Otherwise the stored revision must match. */
  expectedRevision: number | null
  /** The draft this save came from, removed only if it is still the stored one. */
  draft: DraftRef | null
}

/**
 * Every write is one atomic step: it either applies completely or changes nothing.
 * A missing record reads as null. A damaged record reads as invalid and is never overwritten.
 */
export interface PlanStore {
  list(): Promise<StoreResult<PlanList>>
  load(id: string): Promise<StoreResult<Plan | null>>
  readDraft(slot: DraftSlot): Promise<StoreResult<Draft | null>>
  /**
   * Null expects an empty slot and draftRevision 1. Otherwise the stored version must
   * equal `expected`, keep its draftId and advance draftRevision by one.
   */
  writeDraft(draft: Draft, expected: DraftVersion | null): Promise<StoreResult<null>>
  /**
   * Adds or replaces one plan. A newer draft of an existing plan is a conflict.
   * A new plan never removes another tab's draft in the 'new' slot.
   */
  commit(command: CommitCommand): Promise<StoreResult<Plan>>
  discardDraft(ref: DraftRef): Promise<StoreResult<null>>
  /** Removes the plan and its draft together. */
  deletePlan(id: string, expectedRevision: number): Promise<StoreResult<null>>
  /**
   * Removes a damaged plan and its draft after the user confirms. A readable plan is a
   * conflict and stays; use deletePlan for it. A missing record succeeds.
   */
  deleteUnreadablePlan(id: string): Promise<StoreResult<null>>
  /** The same rule for a damaged draft, such as one blocking the 'new' slot. */
  discardUnreadableDraft(slot: DraftSlot): Promise<StoreResult<null>>
}
