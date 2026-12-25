// Synthetic data only.
import type { Draft, Plan, PlanContent } from '../../packages/core/src/index.js'

export const NOW = '2026-12-25T08:00:00.000Z'

export function content(id = 'plan-a'): PlanContent {
  return {
    id,
    name: 'แผนทดลอง',
    payoutMonth: 1,
    payoutYearBE: 2570,
    taxRuleId: 'th-test',
    includeSalary: false,
    income: {
      netMonthlySatang: 5_000_000,
      bonus: { kind: 'months', hundredths: 300 },
      taxChoice: { kind: 'auto' },
    },
    expenses: [
      { id: 'e1', name: 'ตั๋ว', amountSatang: 2_000_000, enabled: true, iconId: 'plane' },
      { id: 'e2', name: 'ตั๋ว', amountSatang: 1, enabled: false },
    ],
  }
}

export const plan = (id = 'plan-a'): Plan => ({
  ...content(id),
  schemaVersion: 1,
  revision: 1,
  updatedAt: NOW,
})

export function newDraft(draftId = 'draft-a', draftRevision = 1): Draft {
  return {
    schemaVersion: 1,
    draftId,
    draftRevision,
    slot: 'new',
    baseRevision: null,
    updatedAt: NOW,
    // Still unnamed, with a row the user has only just added.
    payload: {
      id: 'plan-new',
      name: '',
      payoutYearBE: 2570,
      taxRuleId: null,
      includeSalary: false,
      income: { taxChoice: { kind: 'auto' } },
      expenses: [{ id: 'e1', name: '', enabled: true }],
    },
  }
}

export const planDraft = (saved: Plan, draftId = 'draft-b', draftRevision = 1): Draft => ({
  schemaVersion: 1,
  draftId,
  draftRevision,
  slot: saved.id,
  baseRevision: saved.revision,
  updatedAt: NOW,
  payload: { ...content(saved.id), name: 'กำลังแก้' },
})

/** A record written by a later app version. */
export const futurePlan = (id: string) => ({ ...plan(id), schemaVersion: 2, extra: true })
