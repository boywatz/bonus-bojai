// One open working copy: it autosaves a draft after editing stops and saves on request.
import { SCHEMA_VERSION } from '../domain/plan/schema.js'
import type { Draft, DraftPlan, Plan, PlanContent } from '../domain/plan/types.js'
import type { DraftVersion, PlanStore, StoreError, StoreResult } from './ports/plan-store.js'

export const DRAFT_DELAY_MS = 250

export type PlannerDeps = {
  store: PlanStore
  /** A random id, safe as a record key. */
  newId: () => string
  /** The current time as UTC ISO 8601 with milliseconds. */
  now: () => string
  /** Runs once after the delay. Returns a function that cancels it. */
  schedule: (run: () => void, delayMs: number) => () => void
}

/** Says where the working copy stands, separately from the result of a save. */
export type DraftStatus =
  | { kind: 'idle' }
  | { kind: 'pending' }
  | { kind: 'stored' }
  | { kind: 'failed'; error: StoreError }

export type PlanEditor = {
  /** The working copy. Treat it as read only and pass a new one to change. */
  content(): DraftPlan
  /** The latest confirmed version this editor knows, null before the first save. */
  saved(): Plan | null
  draftStatus(): DraftStatus
  subscribe(listener: (status: DraftStatus) => void): () => void
  change(next: DraftPlan): void
  /** Writes the draft now, at the end of a gesture or before switching plans. */
  flush(): Promise<StoreResult<null>>
  /** Confirms the working copy as the saved version. */
  save(): Promise<StoreResult<Plan>>
  /**
   * Drops unsaved changes. A saved plan goes back to it; a new one is closed. Changes made
   * before this resolves are dropped too, and everything is kept if it fails.
   */
  revert(): Promise<StoreResult<null>>
  /**
   * Stops accepting requests. Writes and saves already asked for still finish. A change
   * still waiting for its timer is dropped, so call flush first to keep it.
   */
  close(): void
}

/** The editable fields only. Stored bookkeeping such as revision is left behind. */
export function draftPlanOf(source: DraftPlan): DraftPlan {
  const { id, name, payoutMonth, payoutYearBE, taxRuleId, includeSalary, income, expenses } = source
  return {
    id,
    name,
    payoutYearBE,
    taxRuleId,
    includeSalary,
    ...(payoutMonth === undefined ? {} : { payoutMonth }),
    income,
    expenses,
  }
}

type Start = {
  content: DraftPlan
  saved: Plan | null
  /** The stored draft this working copy was read from. */
  stored: DraftVersion | null
  /** True when the content is not on disk anywhere yet and should be written. */
  unsaved: boolean
}

const ok = { ok: true, value: null } as const
const conflict = { ok: false, error: { kind: 'conflict' } } as const

export function createPlanEditor(deps: PlannerDeps, start: Start): PlanEditor {
  const { store, newId, now, schedule } = deps
  let { content, saved, stored } = start
  let status: DraftStatus = { kind: stored ? 'stored' : 'idle' }
  /** Counts changes, so that a write can tell whether it is still current. */
  let edits = 0
  let written = 0
  let cancelTimer: (() => void) | null = null
  let saving: Promise<StoreResult<Plan>> | null = null
  /** No new requests are taken. */
  let closed = false
  /** The new plan was thrown away, so nothing queued may bring it back. */
  let discarded = false
  /** Counts successful reverts, so a Save pressed before one saves nothing. */
  let reverts = 0
  let queue: Promise<unknown> = Promise.resolve()
  const listeners = new Set<(status: DraftStatus) => void>()

  const slot = () => saved?.id ?? 'new'
  function report(next: DraftStatus) {
    status = next
    for (const listener of listeners) listener(next)
  }
  function stopTimer() {
    cancelTimer?.()
    cancelTimer = null
  }
  function waitToWrite() {
    stopTimer()
    if (closed) return
    report({ kind: 'pending' })
    cancelTimer = schedule(() => {
      cancelTimer = null
      void write()
    }, DRAFT_DELAY_MS)
  }
  /** Writes and saves run one at a time, in the order they were asked for. */
  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const job = queue.then(work)
    queue = job.catch(() => undefined)
    return job
  }

  function write(): Promise<StoreResult<null>> {
    return closed ? Promise.resolve(conflict) : inTurn(writeDraft)
  }
  /** After a failed save or revert: what is not on disk goes back in line to be written. */
  function keepWork() {
    if (edits === written) return
    // A closed editor takes no timer, so it writes straight after the request that failed.
    if (closed) void inTurn(writeDraft)
    else waitToWrite()
  }
  async function writeDraft(): Promise<StoreResult<null>> {
    if (discarded || edits === written) return ok
    const version = edits
    const next = {
      draftId: stored?.draftId ?? newId(),
      draftRevision: (stored?.draftRevision ?? 0) + 1,
    }
    const draft: Draft = {
      schemaVersion: SCHEMA_VERSION,
      ...next,
      slot: slot(),
      baseRevision: saved?.revision ?? null,
      updatedAt: now(),
      payload: content,
    }
    // Expecting the version this editor wrote last means another tab's write is never replaced.
    const result = await store.writeDraft(draft, stored)
    if (result.ok) {
      stored = next
      written = version
      report({ kind: edits === version ? 'stored' : 'pending' })
    } else report({ kind: 'failed', error: result.error })
    return result
  }

  /** `pressed` and `version` are the working copy as it was when Save was pressed. */
  async function commit(
    pressed: DraftPlan,
    version: number,
    reverted: number,
  ): Promise<StoreResult<Plan>> {
    // A revert ran in between, so what was pressed has been thrown away.
    if (reverted !== reverts) return conflict
    const result = await store.commit({
      // The store validates the whole plan and reports what is still missing.
      plan: pressed as PlanContent,
      updatedAt: now(),
      expectedRevision: saved?.revision ?? null,
      draft: stored ? { slot: slot(), ...stored } : null,
    })
    if (!result.ok) {
      // The timer was cancelled for the save, so keep the work as a draft again.
      keepWork()
      return result
    }
    saved = result.value
    stored = null
    if (edits === version) {
      written = edits
      content = draftPlanOf(result.value)
      report({ kind: 'idle' })
    } else {
      // Changed while saving: that goes into a new draft of the new revision.
      written = version
      waitToWrite()
    }
    return result
  }

  async function discard(): Promise<StoreResult<null>> {
    // Read before removing anything: a failure here must leave the draft where it is.
    let latest: Plan | null = null
    if (saved) {
      const loaded = await store.load(saved.id)
      if (!loaded.ok) return loaded
      if (!loaded.value) {
        // Deleted elsewhere, with its draft: what is held here is no longer on disk.
        edits++
        return conflict
      }
      latest = loaded.value
    }
    if (stored) {
      const removed = await store.discardDraft({ slot: slot(), ...stored })
      if (!removed.ok) return removed
      stored = null
    }
    if (latest) {
      saved = latest
      content = draftPlanOf(latest)
    } else discarded = closed = true
    written = edits
    reverts++
    report({ kind: 'idle' })
    return ok
  }

  if (start.unsaved) {
    edits = 1
    waitToWrite()
  }

  return {
    content: () => content,
    saved: () => saved,
    draftStatus: () => status,
    subscribe(listener) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    change(next) {
      if (closed) return
      content = { ...next, id: content.id }
      edits++
      waitToWrite()
    },
    flush() {
      stopTimer()
      return write()
    },
    save() {
      if (saving) return saving
      if (closed) return Promise.resolve(conflict)
      stopTimer()
      const pressed = content
      const version = edits
      const reverted = reverts
      const job = inTurn(() => commit(pressed, version, reverted))
      saving = job
      const release = () => void (saving = null)
      job.then(release, release)
      return job
    },
    revert() {
      if (closed) return Promise.resolve(conflict)
      stopTimer()
      return inTurn(async () => {
        const result = await discard()
        if (!result.ok) keepWork()
        return result
      })
    },
    close() {
      stopTimer()
      closed = true
    },
  }
}
