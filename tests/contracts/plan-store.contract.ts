// The behaviour every PlanStore must share. W05 runs this against the Dexie adapter.
import { describe, expect, test } from 'vitest'
import { MAX_PLANS, type CommitCommand, type PlanStore } from '../../packages/core/src/index.js'
import { NOW, content, futurePlan, newDraft, plan, planDraft } from '../fakes/fixtures.js'

export type StoreHarness = {
  store: PlanStore
  /** A second, independent connection to the same data, like another browser tab. */
  openPeer(): PlanStore
  seedRawPlan(id: string, record: unknown): Promise<void>
  seedRawDraft(slot: string, record: unknown): Promise<void>
  /**
   * Fails the next write operation. A persistent adapter must fail after its first
   * record change inside the operation, so that a partial write would be visible.
   */
  failNextWrite(kind: 'quota' | 'unavailable'): void
}

const create = (id: string, extra: Partial<CommitCommand> = {}): CommitCommand => ({
  plan: content(id),
  updatedAt: NOW,
  expectedRevision: null,
  draft: null,
  ...extra,
})
const kind = (result: { ok: boolean; error?: { kind: string } }) =>
  result.ok ? 'ok' : result.error?.kind

async function value<T>(result: Promise<{ ok: true; value: T } | { ok: false; error: unknown }>) {
  const settled = await result
  if (!settled.ok) throw new Error('Unexpected store error ' + JSON.stringify(settled.error))
  return settled.value
}

export function planStoreContract(name: string, open: () => Promise<StoreHarness>) {
  describe(name + ' PlanStore contract', () => {
    test('AC07 a saved plan reads back and revisions advance on update', async () => {
      const { store } = await open()
      expect(await value(store.load('plan-a'))).toBeNull()
      expect((await value(store.commit(create('plan-a')))).revision).toBe(1)
      const updated = await value(
        store.commit(
          create('plan-a', {
            expectedRevision: 1,
            plan: { ...content('plan-a'), name: 'ฉบับสอง' },
          }),
        ),
      )
      expect(updated.revision).toBe(2)
      expect(await value(store.load('plan-a'))).toEqual(updated)
    })

    test('the store keeps its own copy', async () => {
      const { store } = await open()
      const command = create('plan-a')
      const saved = await value(store.commit(command))
      command.plan.expenses.length = 0
      saved.expenses.length = 0
      expect((await value(store.load('plan-a')))?.expenses).toHaveLength(2)
    })

    test('a stale revision or a duplicate create changes nothing', async () => {
      const { store } = await open()
      await store.commit(create('plan-a'))
      const before = await value(store.load('plan-a'))
      const changed = { ...content('plan-a'), name: 'ทับ' }
      for (const expectedRevision of [null, 2])
        expect(
          kind(await store.commit(create('plan-a', { expectedRevision, plan: changed }))),
        ).toBe('conflict')
      expect(kind(await store.commit(create('gone', { expectedRevision: 1 })))).toBe('conflict')
      expect(await value(store.load('plan-a'))).toEqual(before)
    })

    test('AC08 the limit blocks a new plan and still allows updates and reuse', async () => {
      const { store } = await open()
      for (let i = 1; i <= MAX_PLANS; i++) await value(store.commit(create('p' + i)))
      expect(kind(await store.commit(create('extra')))).toBe('limit')
      expect(kind(await store.commit(create('p5', { expectedRevision: 1 })))).toBe('ok')
      expect(kind(await store.deletePlan('p1', 9))).toBe('conflict')
      expect(kind(await store.deletePlan('p1', 1))).toBe('ok')
      expect(kind(await store.commit(create('extra')))).toBe('ok')
      expect((await value(store.list())).plans).toHaveLength(MAX_PLANS)
    })

    test('AC22 two saves racing for the last slot create one plan', async () => {
      const { store, openPeer } = await open()
      for (let i = 1; i < MAX_PLANS; i++) await value(store.commit(create('p' + i)))
      const results = await Promise.all([
        store.commit(create('left')),
        openPeer().commit(create('right')),
      ])
      expect(results.map(kind).sort()).toEqual(['limit', 'ok'])
      expect((await value(store.list())).plans).toHaveLength(MAX_PLANS)
    })

    test('two tabs updating one revision keep only one change', async () => {
      const { store, openPeer } = await open()
      await value(store.commit(create('plan-a')))
      const update = (name: string) =>
        create('plan-a', { expectedRevision: 1, plan: { ...content('plan-a'), name } })
      const results = await Promise.all([
        store.commit(update('left')),
        openPeer().commit(update('right')),
      ])
      expect(results.map(kind).sort()).toEqual(['conflict', 'ok'])
      expect((await value(store.load('plan-a')))?.revision).toBe(2)
    })

    test('two tabs writing one draft version keep only one write', async () => {
      const { store, openPeer } = await open()
      await value(store.writeDraft(newDraft(), null))
      const first = { draftId: 'draft-a', draftRevision: 1 }
      const results = await Promise.all([
        store.writeDraft(newDraft('draft-a', 2), first),
        openPeer().writeDraft(newDraft('draft-a', 2), first),
      ])
      expect(results.map(kind).sort()).toEqual(['conflict', 'ok'])
    })

    test('two tabs starting a draft in an empty slot keep only one', async () => {
      const { store, openPeer } = await open()
      const results = await Promise.all([
        store.writeDraft(newDraft('left'), null),
        openPeer().writeDraft(newDraft('right'), null),
      ])
      expect(results.map(kind).sort()).toEqual(['conflict', 'ok'])
    })

    test('a delete racing an update applies only one of them', async () => {
      const { store, openPeer } = await open()
      await value(store.commit(create('plan-a')))
      const results = await Promise.all([
        openPeer().commit(create('plan-a', { expectedRevision: 1 })),
        store.deletePlan('plan-a', 1),
      ])
      expect(results.map(kind).sort()).toEqual(['conflict', 'ok'])
    })

    test('AC15 AC21 every field of a plan and a draft survives a round trip', async () => {
      const { store, openPeer } = await open()
      const full = content('plan-a')
      full.includeSalary = true
      full.income = {
        netMonthlySatang: 0,
        grossMonthlySatang: 1,
        annualBeforeBonusSatang: 2,
        deductionsSatang: 3,
        bonus: { kind: 'months', hundredths: 125, basisSatang: 4 },
        taxChoice: { kind: 'percent', rateBps: 5 },
      }
      Object.assign(full.expenses[0] ?? {}, {
        category: 'travel',
        priority: 'must',
        sliderMaxSatang: 6,
      })
      await value(store.commit(create('plan-a', { plan: full })))
      expect(await value(openPeer().load('plan-a'))).toEqual({
        ...full,
        schemaVersion: 1,
        revision: 1,
        updatedAt: NOW,
      })
      await value(store.writeDraft(newDraft(), null))
      expect(await value(openPeer().readDraft('new'))).toEqual(newDraft())
    })

    test('plans are listed newest first', async () => {
      const { store } = await open()
      for (const [id, updatedAt] of [
        ['middle', '2026-12-25T08:00:00.500Z'],
        ['oldest', '2026-12-25T08:00:00.000Z'],
        ['newest', '2026-12-26T08:00:00.000Z'],
      ] as const)
        await value(store.commit(create(id, { updatedAt })))
      expect((await value(store.list())).plans.map((p) => p.id)).toEqual([
        'newest',
        'middle',
        'oldest',
      ])
    })

    test('AC15 AC16 a draft takes no plan slot and is removed by its own save', async () => {
      const { store } = await open()
      expect(kind(await store.writeDraft(newDraft(), null))).toBe('ok')
      expect((await value(store.list())).plans).toHaveLength(0)
      expect((await value(store.readDraft('new')))?.payload.name).toBe('')
      const ref = { slot: 'new', draftId: 'draft-a', draftRevision: 1 }
      await value(store.commit(create('plan-new', { draft: ref })))
      expect(await value(store.readDraft('new'))).toBeNull()
    })

    test('draft writes advance one version and reject other tabs', async () => {
      const { store } = await open()
      const first = { draftId: 'draft-a', draftRevision: 1 }
      expect(kind(await store.writeDraft(newDraft('draft-a', 2), null))).toBe('conflict')
      await value(store.writeDraft(newDraft(), null))
      expect(kind(await store.writeDraft(newDraft('other'), null))).toBe('conflict')
      expect(kind(await store.writeDraft(newDraft('other', 2), first))).toBe('conflict')
      expect(kind(await store.writeDraft(newDraft('draft-a', 3), first))).toBe('conflict')
      expect(kind(await store.writeDraft(newDraft('draft-a', 2), first))).toBe('ok')
      expect(kind(await store.writeDraft(newDraft('draft-a', 2), first))).toBe('conflict')
      expect((await value(store.readDraft('new')))?.draftRevision).toBe(2)
    })

    test("saving a new plan leaves another tab's new draft alone", async () => {
      const { store } = await open()
      await value(store.writeDraft(newDraft('other'), null))
      const ref = { slot: 'new', draftId: 'mine', draftRevision: 1 }
      expect(kind(await store.commit(create('plan-a', { draft: ref })))).toBe('ok')
      expect((await value(store.readDraft('new')))?.draftId).toBe('other')
    })

    test('an older copy of the same new draft cannot be saved over the newer one', async () => {
      const { store } = await open()
      await value(store.writeDraft(newDraft(), null))
      await value(
        store.writeDraft(newDraft('draft-a', 2), { draftId: 'draft-a', draftRevision: 1 }),
      )
      const stale = { slot: 'new', draftId: 'draft-a', draftRevision: 1 }
      expect(kind(await store.commit(create('plan-new', { draft: stale })))).toBe('conflict')
      expect(await value(store.load('plan-new'))).toBeNull()
    })

    test("an existing plan cannot be saved past another tab's draft", async () => {
      const { store } = await open()
      const saved = await value(store.commit(create('plan-a')))
      await value(store.writeDraft(planDraft(saved), null))
      expect(kind(await store.commit(create('plan-a', { expectedRevision: 1 })))).toBe('conflict')
      const ref = { slot: 'plan-a', draftId: 'draft-b', draftRevision: 1 }
      expect(kind(await store.commit(create('plan-a', { expectedRevision: 1, draft: ref })))).toBe(
        'ok',
      )
      expect(await value(store.readDraft('plan-a'))).toBeNull()
    })

    test('a draft cannot be written against a stale or deleted plan', async () => {
      const { store } = await open()
      const saved = await value(store.commit(create('plan-a')))
      await value(store.commit(create('plan-a', { expectedRevision: 1 })))
      expect(kind(await store.writeDraft(planDraft(saved), null))).toBe('conflict')
      await value(store.deletePlan('plan-a', 2))
      expect(kind(await store.writeDraft(planDraft(saved), null))).toBe('conflict')
    })

    test('discard and delete remove only the matching draft', async () => {
      const { store } = await open()
      const saved = await value(store.commit(create('plan-a')))
      await value(store.writeDraft(planDraft(saved), null))
      await value(store.writeDraft(newDraft(), null))
      const ref = { slot: 'plan-a', draftId: 'draft-b', draftRevision: 1 }
      expect(kind(await store.discardDraft({ ...ref, draftId: 'other' }))).toBe('conflict')
      await value(store.deletePlan('plan-a', 1))
      expect(await value(store.readDraft('plan-a'))).toBeNull()
      expect(await value(store.readDraft('new'))).not.toBeNull()
      expect(kind(await store.discardDraft(ref))).toBe('ok')
      await value(store.discardDraft({ slot: 'new', draftId: 'draft-a', draftRevision: 1 }))
      expect(await value(store.readDraft('new'))).toBeNull()
    })

    test('invalid input is rejected before anything is written', async () => {
      const { store } = await open()
      const bad = { ...content('plan-a'), name: ' ' }
      expect(kind(await store.commit(create('plan-a', { plan: bad })))).toBe('invalid')
      const wrongSlot = { slot: 'plan-a', draftId: 'draft-a', draftRevision: 1 }
      expect(kind(await store.commit(create('plan-a', { draft: wrongSlot })))).toBe('invalid')
      expect((await value(store.list())).plans).toHaveLength(0)
    })

    test.each(['quota', 'unavailable'] as const)(
      'AC08 AC22 a %s failure rolls the whole save back',
      async (failure) => {
        const { store, failNextWrite } = await open()
        const saved = await value(store.commit(create('plan-a')))
        await value(store.writeDraft(planDraft(saved), null))
        const ref = { slot: 'plan-a', draftId: 'draft-b', draftRevision: 1 }
        const update = create('plan-a', { expectedRevision: 1, draft: ref })
        failNextWrite(failure)
        expect(kind(await store.commit(update))).toBe(failure)
        expect(await value(store.load('plan-a'))).toEqual(saved)
        expect(await value(store.readDraft('plan-a'))).not.toBeNull()
        expect(kind(await store.commit(update))).toBe('ok')
      },
    )

    test.each(['quota', 'unavailable'] as const)(
      'a %s failure leaves a plan and draft being removed',
      async (failure) => {
        const { store, failNextWrite } = await open()
        const saved = await value(store.commit(create('plan-a')))
        await value(store.writeDraft(planDraft(saved), null))
        failNextWrite(failure)
        expect(kind(await store.deletePlan('plan-a', 1))).toBe(failure)
        expect(await value(store.load('plan-a'))).toEqual(saved)
        expect(await value(store.readDraft('plan-a'))).toEqual(planDraft(saved))
      },
    )

    test('unreadable records are reported, kept, counted and never overwritten', async () => {
      const { store, seedRawPlan, seedRawDraft } = await open()
      await seedRawPlan('later', futurePlan('later'))
      await seedRawDraft('new', { schemaVersion: 2, slot: 'new' })
      for (let i = 1; i < MAX_PLANS; i++) await value(store.commit(create('p' + i)))
      expect((await value(store.list())).unreadable).toEqual(['later'])
      expect(kind(await store.load('later'))).toBe('invalid')
      expect(kind(await store.commit(create('later', { expectedRevision: 1 })))).toBe('invalid')
      expect(kind(await store.deletePlan('later', 1))).toBe('invalid')
      expect(kind(await store.commit(create('extra')))).toBe('limit')
      expect(kind(await store.writeDraft(newDraft(), null))).toBe('invalid')
      expect(kind(await store.readDraft('new'))).toBe('invalid')
      expect((await value(store.list())).unreadable).toEqual(['later'])
    })

    test('a confirmed delete frees the slot held by a damaged plan', async () => {
      const { store, seedRawPlan, failNextWrite } = await open()
      await seedRawPlan('later', futurePlan('later'))
      for (let i = 1; i < MAX_PLANS; i++) await value(store.commit(create('p' + i)))
      failNextWrite('quota')
      expect(kind(await store.deleteUnreadablePlan('later'))).toBe('quota')
      expect((await value(store.list())).unreadable).toEqual(['later'])
      expect(kind(await store.deleteUnreadablePlan('later'))).toBe('ok')
      expect((await value(store.list())).unreadable).toEqual([])
      expect(kind(await store.commit(create('extra')))).toBe('ok')
      expect(kind(await store.deleteUnreadablePlan('later'))).toBe('ok')
    })

    test('removing a damaged plan removes its draft too', async () => {
      const { store, seedRawPlan, seedRawDraft } = await open()
      await seedRawPlan('later', futurePlan('later'))
      await seedRawDraft('later', planDraft(plan('later')))
      await value(store.deleteUnreadablePlan('later'))
      expect(await value(store.readDraft('later'))).toBeNull()
    })

    test('a late discard never removes a draft another tab has just written', async () => {
      const { store, openPeer, seedRawDraft } = await open()
      await seedRawDraft('new', { schemaVersion: 2, slot: 'new' })
      const peer = openPeer()
      await Promise.all([
        store.discardUnreadableDraft('new'),
        peer.discardUnreadableDraft('new').then(() => peer.writeDraft(newDraft(), null)),
      ])
      expect(await value(store.readDraft('new'))).toEqual(newDraft())
    })

    test('a confirmed discard reopens a slot held by a damaged draft', async () => {
      const { store, seedRawDraft } = await open()
      await seedRawDraft('new', { schemaVersion: 2, slot: 'new' })
      expect(kind(await store.discardUnreadableDraft('new'))).toBe('ok')
      expect(kind(await store.writeDraft(newDraft(), null))).toBe('ok')
    })

    test('readable records cannot be removed as damaged', async () => {
      const { store } = await open()
      const saved = await value(store.commit(create('plan-a')))
      await value(store.writeDraft(planDraft(saved), null))
      expect(kind(await store.deleteUnreadablePlan('plan-a'))).toBe('conflict')
      expect(kind(await store.discardUnreadableDraft('plan-a'))).toBe('conflict')
      expect(await value(store.load('plan-a'))).toEqual(saved)
      expect(await value(store.readDraft('plan-a'))).not.toBeNull()
    })
  })
}
