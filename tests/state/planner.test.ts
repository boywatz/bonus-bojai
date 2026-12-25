// Use cases, run against both stores. Synthetic data only.
import { describe, expect, test, vi } from 'vitest'
import {
  DRAFT_DELAY_MS,
  MAX_PLANS,
  calculateBudget,
  createPlanner,
  estimateIncome,
  type PlanContent,
  type PlanEditor,
  type Planner,
  type PlanStore,
} from '../../packages/core/src/index.js'
import type { StoreHarness } from '../contracts/plan-store.contract.js'
import { content, futurePlan } from '../fakes/fixtures.js'
import { memoryStore } from '../fakes/plan-store.js'
import { dexieHarness } from './dexie-harness.js'

function manualTimers() {
  const waiting = new Set<{ run: () => void; delayMs: number }>()
  return {
    schedule(run: () => void, delayMs: number) {
      const timer = { run, delayMs }
      waiting.add(timer)
      return () => void waiting.delete(timer)
    },
    delays: () => [...waiting].map((timer) => timer.delayMs),
    fire() {
      const due = [...waiting]
      waiting.clear()
      for (const timer of due) timer.run()
    },
  }
}

let ticks = 0
/** One browser tab: its own planner and timers over the shared data. */
function tab(store: PlanStore, label = 'a') {
  const timers = manualTimers()
  let ids = 0
  const planner = createPlanner({
    store,
    newId: () => `${label}-${++ids}`,
    now: () => new Date(Date.UTC(2026, 11, 25, 8, 0, 0, ticks++)).toISOString(),
    schedule: timers.schedule,
  })
  return { planner, timers, store }
}

async function value<T>(result: Promise<{ ok: true; value: T } | { ok: false; error: unknown }>) {
  const settled = await result
  if (!settled.ok) throw new Error('Unexpected error ' + JSON.stringify(settled.error))
  return settled.value
}
const kind = (result: { ok: boolean; error?: { kind: string } }) =>
  result.ok ? 'ok' : result.error?.kind

const filled = (editor: PlanEditor, extra: Partial<PlanContent> = {}): PlanContent => ({
  ...content(editor.content().id),
  ...extra,
})
const spending = (editor: PlanEditor, amountSatang: number) =>
  filled(editor, {
    expenses: [{ id: 'e1', name: 'ตั๋ว', amountSatang, enabled: true, iconId: 'plane' }],
  })
const amountOf = (source: { expenses: readonly { amountSatang?: number }[] }) =>
  source.expenses[0]?.amountSatang

const settled = (editor: PlanEditor, status: string) =>
  vi.waitFor(() => expect(editor.draftStatus().kind).toBe(status))

async function savedPlan(planner: Planner, extra: Partial<PlanContent> = {}) {
  const editor = await value(planner.create(2570))
  editor.change(filled(editor, extra))
  return value(editor.save())
}

describe.each([
  ['in-memory', (): StoreHarness => memoryStore()],
  ['Dexie', (): StoreHarness => dexieHarness()],
])('use cases over the %s store', (_name, open) => {
  test('a new plan starts blank and takes nothing until it changes', async () => {
    const { planner, timers, store } = tab(open().store)
    const editor = await value(planner.create(2570))
    expect(editor.content()).toEqual({
      id: 'a-1',
      name: '',
      payoutYearBE: 2570,
      taxRuleId: null,
      includeSalary: false,
      income: { taxChoice: { kind: 'auto' } },
      expenses: [],
    })
    expect(editor.draftStatus()).toEqual({ kind: 'idle' })
    expect(timers.delays()).toEqual([])
    expect(await value(store.readDraft('new'))).toBeNull()
  })

  test('writes one draft after editing stops, never on every change', async () => {
    const { planner, timers, store } = tab(open().store)
    const editor = await value(planner.create(2570))
    const write = vi.spyOn(store, 'writeDraft')
    const seen: string[] = []
    editor.subscribe((status) => seen.push(status.kind))
    for (const name of ['ท', 'ทร', 'ทริป']) editor.change(filled(editor, { name }))
    expect(write).not.toHaveBeenCalled()
    expect(timers.delays()).toEqual([DRAFT_DELAY_MS])
    expect(DRAFT_DELAY_MS).toBe(250)
    timers.fire()
    await settled(editor, 'stored')
    expect(write).toHaveBeenCalledTimes(1)
    const draft = await value(store.readDraft('new'))
    expect([draft?.draftRevision, draft?.payload.name]).toEqual([1, 'ทริป'])
    expect(seen.at(-1)).toBe('stored')
  })

  test('flush writes at once, keeps one draft id and skips unchanged content', async () => {
    const { planner, timers, store } = tab(open().store)
    const editor = await value(planner.create(2570))
    editor.change(filled(editor, { name: 'หนึ่ง' }))
    expect(kind(await editor.flush())).toBe('ok')
    const first = await value(store.readDraft('new'))
    const write = vi.spyOn(store, 'writeDraft')
    await editor.flush()
    expect(write).not.toHaveBeenCalled()
    editor.change(filled(editor, { name: 'สอง' }))
    await editor.flush()
    const second = await value(store.readDraft('new'))
    expect([second?.draftId, second?.draftRevision]).toEqual([first?.draftId, 2])
    expect(timers.delays()).toEqual([])
  })

  test('the editor keeps its plan id whatever the caller sends', async () => {
    const { planner } = tab(open().store)
    const editor = await value(planner.create(2570))
    editor.change(content('someone-else'))
    expect(editor.content().id).toBe('a-1')
  })

  test('AC15 reload offers the draft, revert gives the save back, save clears the draft', async () => {
    const harness = open()
    const first = tab(harness.store)
    const saved = await savedPlan(first.planner, {
      expenses: [{ id: 'e1', name: 'ตั๋ว', amountSatang: 50_000, enabled: true }],
    })
    const editing = first.planner.edit(saved)
    editing.change(spending(editing, 80_000))
    first.timers.fire()
    await settled(editing, 'stored')

    const reloaded = tab(harness.openPeer(), 'b')
    const opened = await value(reloaded.planner.open(saved.id))
    expect(amountOf(opened!.plan)).toBe(50_000)
    expect(amountOf(opened!.draft!.payload)).toBe(80_000)
    const resumed = await value(reloaded.planner.resume(opened!.draft!))
    expect(amountOf(resumed.content())).toBe(80_000)
    expect(resumed.draftStatus()).toEqual({ kind: 'stored' })

    expect(kind(await resumed.revert())).toBe('ok')
    expect(amountOf(resumed.content())).toBe(50_000)
    expect(resumed.draftStatus()).toEqual({ kind: 'idle' })
    expect(await value(reloaded.store.readDraft(saved.id))).toBeNull()

    resumed.change(spending(resumed, 90_000))
    await value(resumed.save())
    const again = await value(tab(harness.openPeer(), 'c').planner.open(saved.id))
    expect([amountOf(again!.plan), again!.draft]).toEqual([90_000, null])
    expect(reloaded.timers.delays()).toEqual([])
  })

  test('save cancels the timer and a double press saves once', async () => {
    const { planner, timers, store } = tab(open().store)
    const editor = await value(planner.create(2570))
    editor.change(filled(editor))
    const commit = vi.spyOn(store, 'commit')
    const write = vi.spyOn(store, 'writeDraft')
    const [one, two] = await Promise.all([editor.save(), editor.save()])
    expect([kind(one), kind(two)]).toEqual(['ok', 'ok'])
    expect(commit).toHaveBeenCalledTimes(1)
    expect(write).not.toHaveBeenCalled()
    expect(timers.delays()).toEqual([])
    expect(editor.saved()?.revision).toBe(1)
    expect(editor.draftStatus()).toEqual({ kind: 'idle' })
  })

  test('AC08 AC22 saving a fifth plan again updates it instead of adding one', async () => {
    const { planner } = tab(open().store)
    for (let i = 1; i < MAX_PLANS; i++) await savedPlan(planner)
    const editor = await value(planner.create(2570))
    editor.change(filled(editor))
    await value(editor.save())
    expect((await value(editor.save())).revision).toBe(2)
    const listed = await value(planner.list())
    expect([listed.used, listed.limit]).toEqual([MAX_PLANS, MAX_PLANS])
  })

  test('AC16 a failed save keeps the work, and the retry adds exactly one plan', async () => {
    const harness = open()
    const { planner, timers, store } = tab(harness.store)
    const editor = await value(planner.create(2570))
    editor.change(filled(editor, { name: 'งานค้าง' }))
    harness.failNextWrite('quota')
    expect(kind(await editor.save())).toBe('quota')
    expect(editor.content().name).toBe('งานค้าง')
    expect((await value(planner.list())).used).toBe(0)
    timers.fire()
    await settled(editor, 'stored')
    expect((await value(store.readDraft('new')))?.payload.name).toBe('งานค้าง')
    expect(kind(await editor.save())).toBe('ok')
    expect((await value(planner.list())).used).toBe(1)
    expect(await value(store.readDraft('new'))).toBeNull()
  })

  test('a plan missing required fields is not saved and says why', async () => {
    const { planner } = tab(open().store)
    const editor = await value(planner.create(2570))
    const result = await editor.save()
    expect(result.ok).toBe(false)
    expect(!result.ok && result.error.kind === 'invalid' && result.error.issues.length > 0).toBe(
      true,
    )
  })

  test('a failed draft write keeps the work and the next one succeeds', async () => {
    const harness = open()
    const { planner, store } = tab(harness.store)
    const editor = await value(planner.create(2570))
    editor.change(filled(editor, { name: 'หนึ่ง' }))
    harness.failNextWrite('quota')
    expect(kind(await editor.flush())).toBe('quota')
    expect(editor.draftStatus()).toEqual({ kind: 'failed', error: { kind: 'quota' } })
    expect(await value(store.readDraft('new'))).toBeNull()
    expect(kind(await editor.flush())).toBe('ok')
    expect((await value(store.readDraft('new')))?.payload.name).toBe('หนึ่ง')
  })

  test("another tab's new draft is never overwritten", async () => {
    const harness = open()
    const left = tab(harness.store, 'left')
    const right = tab(harness.openPeer(), 'right')
    const one = await value(left.planner.create(2570))
    const two = await value(right.planner.create(2570))
    one.change(filled(one, { name: 'ซ้าย' }))
    await one.flush()
    for (const name of ['ขวา', 'ขวาอีก']) {
      two.change(filled(two, { name }))
      expect(kind(await two.flush())).toBe('conflict')
    }
    expect(two.content().name).toBe('ขวาอีก')
    expect((await value(right.store.readDraft('new')))?.payload.name).toBe('ซ้าย')
    expect(kind(await two.save())).toBe('ok')
    expect((await value(right.store.readDraft('new')))?.payload.name).toBe('ซ้าย')
  })

  test('the same new draft resumed in two tabs is saved only once', async () => {
    const harness = open()
    const left = tab(harness.store, 'left')
    const editor = await value(left.planner.create(2570))
    editor.change(filled(editor))
    await editor.flush()
    const right = tab(harness.openPeer(), 'right')
    const other = await value(right.planner.resume((await value(right.planner.readNewDraft()))!))
    expect(kind(await editor.save())).toBe('ok')
    other.change(filled(other, { name: 'แก้ในอีกแท็บ' }))
    expect(kind(await other.flush())).toBe('conflict')
    expect(kind(await other.save())).toBe('conflict')
    expect((await value(right.planner.list())).used).toBe(1)
  })

  test('changes made while a save is running become a draft of the new revision', async () => {
    const { planner, timers, store } = tab(open().store)
    const editor = await value(planner.create(2570))
    editor.change(filled(editor, { name: 'ก่อน' }))
    const commit = store.commit.bind(store)
    let release = () => {}
    const gate = new Promise<void>((resolve) => (release = resolve))
    vi.spyOn(store, 'commit').mockImplementationOnce(async (command) => {
      await gate
      return commit(command)
    })
    const saving = editor.save()
    editor.change(filled(editor, { name: 'ระหว่าง' }))
    timers.fire()
    release()
    const saved = await value(saving)
    expect(saved.name).toBe('ก่อน')
    expect(editor.content().name).toBe('ระหว่าง')
    await editor.flush()
    const draft = await value(store.readDraft(saved.id))
    expect([draft?.baseRevision, draft?.payload.name]).toEqual([1, 'ระหว่าง'])
    expect(await value(store.readDraft('new'))).toBeNull()
  })

  test('AC07 AC21 a copy gets new ids, the same name and icons, and leaves the source', async () => {
    const { planner, timers, store } = tab(open().store)
    const source = await savedPlan(planner)
    const before = structuredClone(source)
    const copy = await value(planner.clone(source))
    const made = copy.content()
    expect(made.id).not.toBe(source.id)
    expect(made.name).toBe(source.name)
    expect(made.expenses.map((e) => [e.name, e.iconId])).toEqual(
      source.expenses.map((e) => [e.name, e.iconId]),
    )
    const ids = new Set([...made.expenses, ...source.expenses].map((e) => e.id))
    expect(ids.size).toBe(made.expenses.length + source.expenses.length)
    expect((await value(planner.list())).used).toBe(1)
    timers.fire()
    await settled(copy, 'stored')
    expect((await value(store.readDraft('new')))?.payload.id).toBe(made.id)
    copy.change({ ...made, name: 'ฉบับ B', payoutMonth: 2 })
    await value(copy.save())
    expect(await value(store.load(source.id))).toEqual(before)
    expect((await value(planner.list())).used).toBe(2)
  })

  test('AC07 a copy can be cancelled without touching the source', async () => {
    const { planner, store } = tab(open().store)
    const source = await savedPlan(planner)
    const copy = await value(planner.clone(source))
    await copy.flush()
    expect(kind(await copy.revert())).toBe('ok')
    expect(await value(store.readDraft('new'))).toBeNull()
    expect(await value(store.load(source.id))).toEqual(source)
    expect(kind(await copy.save())).toBe('conflict')
  })

  test('AC08 five plans block a new plan and a copy, and keep a waiting draft usable', async () => {
    const harness = open()
    const { planner } = tab(harness.store)
    for (let i = 1; i < MAX_PLANS; i++) await savedPlan(planner)
    const waiting = await value(planner.create(2570))
    // A second tab started its own new plan before the first one wrote a draft.
    const last = tab(harness.openPeer(), 'b')
    const other = await value(last.planner.create(2570))
    waiting.change(filled(waiting, { name: 'รอที่ว่าง' }))
    await waiting.flush()
    other.change(filled(other))
    const fifth = await value(other.save())

    expect(kind(await planner.create(2570))).toBe('limit')
    expect(kind(await planner.clone(fifth))).toBe('limit')
    const draft = await value(planner.readNewDraft())
    const resumed = await value(planner.resume(draft!))
    expect(resumed.content().name).toBe('รอที่ว่าง')
    expect(kind(await resumed.save())).toBe('limit')
    expect(kind(await planner.edit(fifth).save())).toBe('ok')

    expect(kind(await planner.deletePlan(fifth.id, fifth.revision))).toBe('conflict')
    expect(kind(await planner.deletePlan(fifth.id, fifth.revision + 1))).toBe('ok')
    expect(kind(await resumed.save())).toBe('ok')
  })

  test('a waiting new draft must be resumed or discarded before another is started', async () => {
    const { planner } = tab(open().store)
    const source = await savedPlan(planner)
    const editor = await value(planner.create(2570))
    editor.change(filled(editor, { name: 'ค้าง' }))
    await editor.flush()
    for (const result of [await planner.create(2570), await planner.clone(source)])
      expect(!result.ok && result.error.kind === 'draft-exists').toBe(true)
    const draft = await value(planner.readNewDraft())
    await value(
      planner.discardDraft({
        slot: 'new',
        draftId: draft!.draftId,
        draftRevision: draft!.draftRevision,
      }),
    )
    expect(kind(await planner.create(2570))).toBe('ok')
  })

  test('a damaged new draft is reported and can be discarded', async () => {
    const harness = open()
    await harness.seedRawDraft('new', { schemaVersion: 2, slot: 'new' })
    const { planner } = tab(harness.store)
    expect(kind(await planner.create(2570))).toBe('invalid')
    await value(planner.discardUnreadableDraft('new'))
    expect(kind(await planner.create(2570))).toBe('ok')
  })

  test('a damaged plan is listed, counts toward the limit and can be deleted', async () => {
    const harness = open()
    await harness.seedRawPlan('later', futurePlan('later'))
    const { planner } = tab(harness.store)
    const listed = await value(planner.list())
    expect([listed.used, listed.unreadable]).toEqual([1, ['later']])
    expect(kind(await planner.open('later'))).toBe('invalid')
    await value(planner.deleteUnreadablePlan('later'))
    expect((await value(planner.list())).used).toBe(0)
    expect(await value(planner.open('later'))).toBeNull()
  })

  test('a damaged draft does not hide its saved plan', async () => {
    const harness = open()
    const { planner } = tab(harness.store)
    const saved = await savedPlan(planner)
    await harness.seedRawDraft(saved.id, { schemaVersion: 2, slot: saved.id })
    const opened = await value(planner.open(saved.id))
    expect(opened).toEqual({ plan: saved, draft: null, draftUnreadable: 'newer-version' })
    await value(planner.discardUnreadableDraft(saved.id))
    expect(await value(planner.open(saved.id))).toEqual({
      plan: saved,
      draft: null,
      draftUnreadable: null,
    })
    await harness.seedRawDraft(saved.id, { schemaVersion: 1, slot: saved.id })
    expect((await value(planner.open(saved.id)))!.draftUnreadable).toBe('damaged')
  })

  test('without storage a plan can still be worked on in memory', async () => {
    const down = async () => ({ ok: false as const, error: { kind: 'unavailable' as const } })
    const store = {
      list: down,
      load: down,
      readDraft: down,
      writeDraft: down,
      commit: down,
      discardDraft: down,
      deletePlan: down,
      deleteUnreadablePlan: down,
      discardUnreadableDraft: down,
    } as PlanStore
    const { planner } = tab(store)
    const editor = await value(planner.create(2570))
    editor.change(filled(editor, { name: 'ชั่วคราว' }))
    expect(kind(await editor.flush())).toBe('unavailable')
    expect(kind(await editor.save())).toBe('unavailable')
    expect(editor.content().name).toBe('ชั่วคราว')
    expect(kind(await planner.list())).toBe('unavailable')
  })

  test('a timer that outlives a deleted plan recreates nothing', async () => {
    const { planner, timers, store } = tab(open().store)
    const saved = await savedPlan(planner)
    const editor = planner.edit(saved)
    editor.change(spending(editor, 1))
    await value(planner.deletePlan(saved.id, saved.revision))
    timers.fire()
    await settled(editor, 'failed')
    expect(await value(store.readDraft(saved.id))).toBeNull()
    expect((await value(planner.list())).used).toBe(0)
  })

  test('a revert that would remove a newer draft from another tab is refused', async () => {
    const harness = open()
    const left = tab(harness.store, 'left')
    const saved = await savedPlan(left.planner)
    const editor = left.planner.edit(saved)
    editor.change(spending(editor, 1))
    await editor.flush()
    const right = tab(harness.openPeer(), 'right')
    const other = await value(
      right.planner.resume((await value(right.planner.open(saved.id)))!.draft!),
    )
    other.change(spending(other, 2))
    await other.flush()
    expect(kind(await editor.revert())).toBe('conflict')
    expect(amountOf(editor.content())).toBe(1)
    expect(amountOf((await value(right.store.readDraft(saved.id)))!.payload)).toBe(2)
  })

  test('a revert that cannot read the saved plan keeps the draft it reported', async () => {
    const { planner, store } = tab(open().store)
    const saved = await savedPlan(planner)
    const editor = planner.edit(saved)
    editor.change(spending(editor, 80_000))
    await editor.flush()
    vi.spyOn(store, 'load').mockResolvedValueOnce({ ok: false, error: { kind: 'unavailable' } })
    expect(kind(await editor.revert())).toBe('unavailable')
    expect(editor.draftStatus()).toEqual({ kind: 'stored' })
    expect(amountOf(editor.content())).toBe(80_000)
    expect(amountOf((await value(store.readDraft(saved.id)))!.payload)).toBe(80_000)
  })

  test('a failed revert writes the change that was still waiting', async () => {
    const { planner, timers, store } = tab(open().store)
    const saved = await savedPlan(planner)
    const editor = planner.edit(saved)
    editor.change(spending(editor, 80_000))
    vi.spyOn(store, 'load').mockResolvedValueOnce({ ok: false, error: { kind: 'unavailable' } })
    expect(kind(await editor.revert())).toBe('unavailable')
    expect(timers.delays()).toEqual([DRAFT_DELAY_MS])
    timers.fire()
    await settled(editor, 'stored')
    expect(amountOf((await value(store.readDraft(saved.id)))!.payload)).toBe(80_000)
  })

  test('reverting a plan deleted elsewhere never claims the work is stored', async () => {
    const { planner, timers } = tab(open().store)
    const saved = await savedPlan(planner)
    const editor = planner.edit(saved)
    editor.change(spending(editor, 80_000))
    await editor.flush()
    await value(planner.deletePlan(saved.id, saved.revision))
    expect(kind(await editor.revert())).toBe('conflict')
    expect(editor.draftStatus().kind).toBe('pending')
    timers.fire()
    await settled(editor, 'failed')
    expect(amountOf(editor.content())).toBe(80_000)
  })

  test('changes made before a revert finishes are dropped with the rest', async () => {
    const { planner, timers, store } = tab(open().store)
    const saved = await savedPlan(planner)
    const editor = planner.edit(saved)
    const reverting = editor.revert()
    editor.change(spending(editor, 1))
    await value(reverting)
    expect(editor.content().expenses).toEqual(saved.expenses)
    timers.fire()
    await editor.flush()
    expect(await value(store.readDraft(saved.id))).toBeNull()
  })

  test('a draft read before another tab saved cannot be resumed over that save', async () => {
    const harness = open()
    const left = tab(harness.store, 'left')
    const saved = await savedPlan(left.planner)
    const editor = left.planner.edit(saved)
    editor.change(spending(editor, 1))
    await editor.flush()
    const right = tab(harness.openPeer(), 'right')
    const stale = (await value(right.planner.open(saved.id)))!.draft!
    editor.change(spending(editor, 2))
    await value(editor.save())
    expect(kind(await right.planner.resume(stale))).toBe('conflict')
  })

  test('the status stays pending while newer changes wait behind a write', async () => {
    const { planner, store } = tab(open().store)
    const editor = await value(planner.create(2570))
    const write = store.writeDraft.bind(store)
    let release = () => {}
    const gate = new Promise<void>((resolve) => (release = resolve))
    const spy = vi.spyOn(store, 'writeDraft').mockImplementationOnce(async (draft, expected) => {
      await gate
      return write(draft, expected)
    })
    editor.change(filled(editor, { name: 'หนึ่ง' }))
    const flushing = editor.flush()
    await vi.waitFor(() => expect(spy).toHaveBeenCalled())
    editor.change(filled(editor, { name: 'สอง' }))
    release()
    await flushing
    expect(editor.draftStatus()).toEqual({ kind: 'pending' })
  })

  test('saving a plan leaves a damaged draft and the saved version alone', async () => {
    const harness = open()
    const { planner, store } = tab(harness.store)
    const saved = await savedPlan(planner)
    await harness.seedRawDraft(saved.id, { schemaVersion: 2, slot: saved.id })
    expect(kind(await planner.edit(saved).save())).toBe('invalid')
    expect(await value(store.load(saved.id))).toEqual(saved)
    expect(kind(await store.readDraft(saved.id))).toBe('invalid')
  })

  test('close lets a write or save that was already asked for finish', async () => {
    const { planner, store } = tab(open().store)
    const editor = await value(planner.create(2570))
    editor.change(filled(editor, { name: 'ก่อนปิด' }))
    const flushing = editor.flush()
    editor.close()
    expect(kind(await flushing)).toBe('ok')
    expect((await value(store.readDraft('new')))?.payload.name).toBe('ก่อนปิด')
    expect(kind(await editor.flush())).toBe('conflict')

    const next = await value(tab(open().store).planner.create(2570))
    next.change(filled(next))
    const saving = next.save()
    next.close()
    expect(kind(await saving)).toBe('ok')
  })

  test('a save asked for behind the discard of a new plan does not bring it back', async () => {
    const { planner } = tab(open().store)
    const editor = await value(planner.create(2570))
    editor.change(filled(editor))
    await editor.flush()
    const [reverted, saved] = await Promise.all([editor.revert(), editor.save()])
    expect([kind(reverted), kind(saved)]).toEqual(['ok', 'conflict'])
    expect((await value(planner.list())).used).toBe(0)
  })

  test.each([true, false])(
    'Save pressed during a revert saves nothing (another tab saved: %s)',
    async (otherSaved) => {
      const harness = open()
      const left = tab(harness.store, 'left')
      const saved = await savedPlan(left.planner)
      const editor = left.planner.edit(saved)
      editor.change(spending(editor, 1))
      let latest = saved
      if (otherSaved) {
        const right = tab(harness.openPeer(), 'right')
        const other = right.planner.edit(saved)
        other.change(spending(other, 2))
        latest = await value(other.save())
      }
      const [reverted, pressed] = await Promise.all([editor.revert(), editor.save()])
      expect([kind(reverted), kind(pressed)]).toEqual(['ok', 'conflict'])
      expect(await value(left.store.load(saved.id))).toEqual(latest)
      expect(editor.content().expenses).toEqual(latest.expenses)
      expect(kind(await editor.save())).toBe('ok')
    },
  )

  test.each(['save', 'revert'] as const)(
    'closing before a failing %s settles still keeps the work as a draft',
    async (action) => {
      const { planner, store } = tab(open().store)
      const saved = await savedPlan(planner)
      const editor = planner.edit(saved)
      editor.change(spending(editor, 80_000))
      const down = { ok: false, error: { kind: 'unavailable' } } as const
      if (action === 'save') vi.spyOn(store, 'commit').mockResolvedValueOnce(down)
      else vi.spyOn(store, 'load').mockResolvedValueOnce(down)
      const running = editor[action]()
      editor.close()
      expect(kind(await running)).toBe('unavailable')
      await vi.waitFor(async () =>
        expect(amountOf((await value(store.readDraft(saved.id)))!.payload)).toBe(80_000),
      )
    },
  )

  test('a revert asked for after close removes nothing', async () => {
    const { planner, store } = tab(open().store)
    const editor = await value(planner.create(2570))
    editor.change(filled(editor, { name: 'เก็บไว้' }))
    await editor.flush()
    editor.close()
    expect(kind(await editor.revert())).toBe('conflict')
    expect((await value(store.readDraft('new')))?.payload.name).toBe('เก็บไว้')
  })

  test('close drops the waiting write', async () => {
    const { planner, timers, store } = tab(open().store)
    const editor = await value(planner.create(2570))
    editor.change(filled(editor))
    editor.close()
    expect(timers.delays()).toEqual([])
    await editor.flush()
    editor.change(filled(editor))
    expect(timers.delays()).toEqual([])
    expect(await value(store.readDraft('new'))).toBeNull()
  })

  test('AC14 an overspent budget saves and reopens with every row', async () => {
    const { planner } = tab(open().store)
    const expenses = [{ id: 'e1', name: 'ทริป', amountSatang: 12_500_000, enabled: true }]
    const saved = await savedPlan(planner, {
      taxRuleId: null,
      income: {
        bonus: { kind: 'fixed', amountSatang: 10_000_000 },
        taxChoice: { kind: 'amount', amountSatang: 0 },
      },
      expenses,
    })
    const opened = await value(planner.open(saved.id))
    expect(opened!.plan.expenses).toEqual(expenses)
    const budget = calculateBudget({
      netBonusSatang: 10_000_000,
      netSalarySatang: null,
      includeSalary: false,
      expenses: opened!.plan.expenses,
    })
    expect(budget.ok && budget.remainingSatang).toBe(-2_500_000)
  })

  test('AC05 reopened figures match, with either budget choice', async () => {
    const { planner } = tab(open().store)
    for (const [includeSalary, remaining] of [
      [false, 4_000_000],
      [true, 9_000_000],
    ] as const) {
      const saved = await savedPlan(planner, {
        includeSalary,
        taxRuleId: null,
        income: {
          netMonthlySatang: 5_000_000,
          bonus: { kind: 'months', hundredths: 300 },
          taxChoice: { kind: 'percent', rateBps: 1_000 },
        },
        expenses: [{ id: 'e1', name: 'รวม', amountSatang: 9_500_000, enabled: true }],
      })
      const { plan } = (await value(planner.open(saved.id)))!
      const { netBonus, netSalary } = estimateIncome(plan)
      if (!netBonus.known || !netSalary.known) throw new Error('unknown income')
      expect(netBonus.satang).toBe(13_500_000)
      const budget = calculateBudget({
        netBonusSatang: netBonus.satang,
        netSalarySatang: netSalary.satang,
        includeSalary: plan.includeSalary,
        expenses: plan.expenses,
      })
      expect(budget.ok && budget.remainingSatang).toBe(remaining)
    }
  })
})
