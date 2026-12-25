import { describe, expect, it } from 'vitest'
import {
  budgetShareBps,
  calculateBudget,
  sliderEndSatang,
  type BudgetInput,
} from '../../packages/core/src/domain/budget/index.js'

const baht = (value: number) => value * 100
const row = (amount: number, enabled = true) => ({ enabled, amountSatang: baht(amount) })
const input = (over: Partial<BudgetInput> = {}): BudgetInput => ({
  netBonusSatang: baht(90_000),
  netSalarySatang: null,
  includeSalary: false,
  expenses: [],
  ...over,
})
const solve = (value: BudgetInput) => {
  const result = calculateBudget(value)
  if (!result.ok) throw new Error(result.reason)
  return result
}
const remaining = (over: Partial<BudgetInput>) => solve(input(over)).remainingSatang

describe('calculateBudget', () => {
  it('AC04 counts only enabled rows through edit, toggle and delete', () => {
    expect(remaining({ expenses: [row(25_000)] })).toBe(baht(65_000))
    expect(remaining({ expenses: [row(30_000)] })).toBe(baht(60_000))
    expect(remaining({ expenses: [row(30_000, false)] })).toBe(baht(90_000))
    expect(remaining({ expenses: [row(30_000)] })).toBe(baht(60_000))
    expect(remaining({ expenses: [] })).toBe(baht(90_000))
  })

  it('AC05 switches between bonus only and bonus with salary', () => {
    const base = input({
      netBonusSatang: baht(135_000),
      netSalarySatang: baht(50_000),
      expenses: [row(95_000)],
    })
    const bonusOnly = solve(base)
    expect(bonusOnly.remainingSatang).toBe(baht(40_000))
    expect(solve({ ...base, includeSalary: true })).toMatchObject({
      startingSatang: baht(185_000),
      remainingSatang: baht(90_000),
    })
    expect(solve({ ...base, includeSalary: false })).toEqual(bonusOnly)
  })

  it('AC06 and AC14 keep the sign and report a positive shortfall', () => {
    const at = (expenses: BudgetInput['expenses']) =>
      solve(input({ netBonusSatang: baht(100), expenses }))
    expect(at([row(40)]).remainingSatang).toBe(baht(60))
    expect(at([row(40), row(30)]).remainingSatang).toBe(baht(30))
    expect(at([row(40), row(30), row(50)])).toMatchObject({
      remainingSatang: baht(-20),
      shortfallSatang: baht(20),
    })
    expect(solve(input({ netBonusSatang: baht(100_000), expenses: [row(125_000)] }))).toMatchObject(
      { remainingSatang: baht(-25_000), shortfallSatang: baht(25_000) },
    )
  })

  it('AC13 ignores optional fields and slider ceilings', () => {
    const extra = { ...row(500), category: 'fun', priority: 'nice', sliderMaxSatang: baht(300) }
    expect(solve(input({ expenses: [extra] })).spentSatang).toBe(baht(500))
  })

  it('AC18 adds a ticket and switches it off again', () => {
    const at = (expenses: BudgetInput['expenses']) =>
      remaining({ netBonusSatang: baht(67_500), expenses })
    expect(at([row(20_000)])).toBe(baht(47_500))
    expect(at([row(20_000, false)])).toBe(baht(67_500))
  })

  it('rejects the combined budget when salary is unknown, and only then', () => {
    expect(calculateBudget(input({ includeSalary: true }))).toEqual({
      ok: false,
      reason: 'salary-unknown',
    })
    expect(solve(input()).startingSatang).toBe(baht(90_000))
    expect(solve(input({ includeSalary: true, netSalarySatang: 0 })).startingSatang).toBe(
      baht(90_000),
    )
  })

  it('handles the safe integer limit', () => {
    const max = Number.MAX_SAFE_INTEGER
    const full = { enabled: true, amountSatang: max }
    const one = { enabled: true, amountSatang: 1 }
    const overflow = { ok: false, reason: 'overflow' }
    expect(
      calculateBudget(input({ netBonusSatang: max, netSalarySatang: 1, includeSalary: true })),
    ).toEqual(overflow)
    expect(calculateBudget(input({ expenses: [full, one] }))).toEqual(overflow)
    expect(solve(input({ expenses: [full, { ...one, enabled: false }] })).spentSatang).toBe(max)
    expect(solve(input({ netBonusSatang: 0, expenses: [full] }))).toMatchObject({
      remainingSatang: -max,
      shortfallSatang: max,
    })
  })

  it.each([
    ['no input', null],
    ['negative bonus', { ...input(), netBonusSatang: -1 }],
    ['text bonus', { ...input(), netBonusSatang: '100' }],
    ['fractional salary', { ...input(), netSalarySatang: 0.5 }],
    ['missing salary', { ...input(), netSalarySatang: undefined }],
    ['text flag', { ...input(), includeSalary: 'false' }],
    ['rows not a list', { ...input(), expenses: {} }],
    ['empty row', { ...input(), expenses: [null] }],
    ['hole in rows', { ...input(), expenses: new Array(1) }],
    ['text enabled', { ...input(), expenses: [{ enabled: 'no', amountSatang: 1 }] }],
    ['bad disabled amount', { ...input(), expenses: [{ enabled: false, amountSatang: NaN }] }],
  ])('returns invalid-input for %s', (_, value) => {
    expect(calculateBudget(value as BudgetInput)).toEqual({ ok: false, reason: 'invalid-input' })
  })

  it('does not mutate its input, including on failure', () => {
    for (const value of [
      input({ expenses: [row(1), row(2, false)] }),
      input({ includeSalary: true, expenses: [row(1)] }),
      input({ expenses: [{ enabled: true, amountSatang: -1 }] }),
    ]) {
      const before = structuredClone(value)
      Object.freeze(value.expenses)
      value.expenses.forEach(Object.freeze)
      calculateBudget(Object.freeze(value))
      expect(value).toEqual(before)
    }
  })

  it('holds the invariants over seeded random plans', () => {
    let seed = 20261225
    const next = (limit: number) => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      return Math.floor((seed / 2 ** 32) * limit)
    }
    for (let round = 0; round < 500; round++) {
      const expenses = Array.from({ length: next(12) }, () => ({
        enabled: next(2) === 0,
        amountSatang: next(5_000_000),
      }))
      const value = input({
        netBonusSatang: next(20_000_000),
        netSalarySatang: next(10_000_000),
        includeSalary: next(2) === 0,
        expenses,
      })
      const result = solve(value)
      const spent = expenses.reduce((sum, e) => sum + (e.enabled ? e.amountSatang : 0), 0)
      expect(result.spentSatang).toBe(spent)
      expect(result.spentSatang + result.remainingSatang).toBe(result.startingSatang)
      expect(result.shortfallSatang).toBe(Math.max(0, -result.remainingSatang))
      expect(solve({ ...value, expenses: [...expenses].reverse() })).toEqual(result)

      const toggled = { ...value, includeSalary: !value.includeSalary }
      solve(toggled)
      expect(solve({ ...toggled, includeSalary: value.includeSalary })).toEqual(result)
      const flip = (rows: typeof expenses) => rows.map((e) => ({ ...e, enabled: !e.enabled }))
      expect(solve({ ...value, expenses: flip(flip(expenses)) })).toEqual(result)
    }
  })
})

describe('budgetShareBps', () => {
  it('has no share for a zero budget', () => {
    expect(budgetShareBps(0, 0)).toBeNull()
    expect(budgetShareBps(100, 0)).toBeNull()
  })

  it('reports shares, including over budget', () => {
    expect(budgetShareBps(25, 100)).toBe(2_500)
    expect(budgetShareBps(150, 100)).toBe(15_000)
    expect(budgetShareBps(-1, 100)).toBeNull()
  })
})

describe('sliderEndSatang', () => {
  type Input = Parameters<typeof sliderEndSatang>[0]
  const end = (over: Partial<Input> = {}) =>
    sliderEndSatang({ amountSatang: baht(5_000), startingSatang: baht(135_000), ...over })

  it('CR-002 SL1 runs to the starting budget without a ceiling', () => {
    expect(end()).toBe(baht(135_000))
  })

  it('CR-002 SL2 keeps at least one baht when the budget is zero', () => {
    expect(end({ amountSatang: 0, startingSatang: 0 })).toBe(100)
  })

  it('CR-002 SL3 never clips an amount above the budget', () => {
    expect(end({ amountSatang: baht(200_000) })).toBe(baht(200_000))
  })

  it('CR-002 SL4 prefers the ceiling over the budget, in both directions', () => {
    expect(end({ sliderMaxSatang: baht(20_000) })).toBe(baht(20_000))
    expect(end({ sliderMaxSatang: baht(500_000) })).toBe(baht(500_000))
    expect(end({ sliderMaxSatang: baht(1_000) })).toBe(baht(5_000))
  })

  it('CR-002 SL5 falls back to the amount when the budget is unknown', () => {
    expect(end({ startingSatang: null })).toBe(baht(5_000))
    expect(end({ amountSatang: 0, startingSatang: null })).toBe(100)
  })

  it('CR-002 SL6 holds the range while dragging and grows when typing past it', () => {
    expect(end({ startingSatang: null, heldEndSatang: baht(135_000) })).toBe(baht(135_000))
    expect(end({ amountSatang: baht(200_000), heldEndSatang: baht(135_000) })).toBe(baht(200_000))
    // Dragging back down keeps the held range with a known budget and with a ceiling.
    expect(end({ heldEndSatang: baht(200_000) })).toBe(baht(200_000))
    expect(end({ sliderMaxSatang: baht(20_000), heldEndSatang: baht(30_000) })).toBe(baht(30_000))
  })

  it('CR-002 narrows when recomputed for a smaller budget without the held end', () => {
    expect(end({ startingSatang: baht(90_000) })).toBe(baht(90_000))
  })

  it('CR-002 SL7 returns null for unusable input', () => {
    for (const startingSatang of [-1, 1.5, NaN, undefined as unknown as number]) {
      expect(end({ startingSatang })).toBeNull()
      expect(end({ startingSatang, sliderMaxSatang: baht(20_000) })).toBeNull()
    }
    expect(end({ amountSatang: -1 })).toBeNull()
    expect(end({ sliderMaxSatang: 1.5 })).toBeNull()
    expect(end({ heldEndSatang: NaN })).toBeNull()
    expect(sliderEndSatang(undefined as unknown as Input)).toBeNull()
  })
})
