import { describe, expect, test } from 'vitest'
import {
  TAX_RULES,
  annualTaxSatang,
  estimateIncome,
  findTaxRule,
  progressiveTaxSatang,
  taxableSatang,
  validatePlan,
  type Amount,
  type Income,
} from '../../packages/core/src/index.js'
import { plan } from '../fakes/fixtures.js'

const b = (baht: number) => Math.round(baht * 100)
const rule = TAX_RULES[0]!
const auto = { kind: 'auto' } as const
const percent = (rateBps: number) => ({ kind: 'percent', rateBps }) as const
const amount = (baht: number) => ({ kind: 'amount', amountSatang: b(baht) }) as const
const fixed = (baht: number) => ({ kind: 'fixed', amountSatang: b(baht) }) as const
const months = (count: number, basis?: number) => ({
  kind: 'months' as const,
  hundredths: b(count),
  ...(basis === undefined ? {} : { basisSatang: b(basis) }),
})
const run = (income: Income, payoutYearBE = 2570, taxRuleId: string | null = null) =>
  estimateIncome({ income, payoutYearBE, taxRuleId })
const value = (result: Amount) => (result.known ? result.satang / 100 : result.reason)
const money = (income: Income) => {
  const r = run(income)
  return [r.netSalary, r.bonusTax, r.netBonus, r.totalIncoming].map(value)
}
const net3: Income = { netMonthlySatang: b(50_000), bonus: months(3), taxChoice: auto }
const annual = (B: number, G: number, D?: number): Income => ({
  annualBeforeBonusSatang: b(B),
  bonus: fixed(G),
  taxChoice: auto,
  ...(D === undefined ? {} : { deductionsSatang: b(D) }),
})

describe('TAX-CASES', () => {
  test('T01 net only', () => {
    const r = run(net3)
    expect(value(r.priorAnnual)).toBe(600_000)
    expect(value(r.grossBonus)).toBe(150_000)
    expect(money(net3)).toEqual([50_000, 22_500, 127_500, 177_500])
    expect(r.notes).toEqual(['net-used-as-base', 'deductions-not-included'])
    expect(r.taxRuleId).toBe(rule.id)
    expect(taxableSatang(b(600_000), 0, rule)).toBe(b(500_000))
    expect(taxableSatang(b(750_000), 0, rule)).toBe(b(650_000))
  })
  test('T02 with deductions', () => {
    const income = { ...net3, deductionsSatang: b(60_000) }
    expect(money(income)).toEqual([50_000, 19_500, 130_500, 180_500])
    expect(run(income).notes).toEqual(['net-used-as-base'])
  })
  test('T03 gross only estimates salary', () => {
    const income: Income = { grossMonthlySatang: b(50_000), bonus: months(3), taxChoice: auto }
    expect(money(income)).toEqual([47_708.33, 22_500, 127_500, 175_208.33])
    const r = run(income)
    expect(r.netSalary).toMatchObject({ source: 'estimated' })
    expect(r.notes).toEqual([
      'deductions-not-included',
      'salary-estimate-excludes-other-deductions',
    ])
  })
  test('T04 bonus without income base', () => {
    const income: Income = { bonus: fixed(100_000), taxChoice: auto }
    expect(money(income)).toEqual([
      'missing-salary',
      'missing-income-base',
      'missing-income-base',
      'missing-salary',
    ])
    expect(run(income).effectiveRateBps).toBeNull()
    expect(money({ ...income, taxChoice: percent(1_000) })).toEqual([
      'missing-salary',
      10_000,
      90_000,
      'missing-salary',
    ])
  })
  test('T05 zero bonus', () => {
    const r = run(annual(600_000, 0))
    expect([value(r.bonusTax), value(r.netBonus), r.effectiveRateBps]).toEqual([0, 0, null])
  })
  test('T06 deduction above bonus is reported and blocks save', () => {
    const before = run({ bonus: fixed(100_000), taxChoice: amount(90_000) })
    expect(value(before.netBonus)).toBe(10_000)
    const after = run({ bonus: fixed(80_000), taxChoice: amount(90_000) })
    expect(value(after.bonusTax)).toBe('deduction-exceeds-bonus')
    expect(value(after.netBonus)).toBe('deduction-exceeds-bonus')
    const saved = plan()
    saved.income = { ...saved.income, bonus: fixed(80_000), taxChoice: amount(90_000) }
    expect(validatePlan(saved).ok).toBe(false)
  })
  test.each([
    [2569, null],
    [2571, null],
    [2571, rule.id],
    [2570, 'th-unknown'],
  ])('T07 year %i rule %s gives no automatic figure', (year, id) => {
    const income: Income = { grossMonthlySatang: b(50_000), bonus: months(2), taxChoice: auto }
    const r = run(income, year, id)
    expect(r.taxRuleId).toBeNull()
    for (const result of [r.netSalary, r.bonusTax, r.netBonus, r.totalIncoming])
      expect(value(result)).toBe('unsupported-year')
    expect(value(r.grossBonus)).toBe(100_000)
    expect(r.notes).toEqual([])
    const manual = run({ ...income, taxChoice: percent(1_000) }, year, id)
    expect(value(manual.netBonus)).toBe(90_000)
  })
  test('T07 saved rule id is honoured', () => {
    expect(run(net3, 2570, rule.id).taxRuleId).toBe(rule.id)
    expect(findTaxRule(2570, rule.id)).toBe(rule)
    expect(rule.releaseVerified).toBe(false)
  })
  test('T08 explicit zero net and company basis', () => {
    const r = run({
      grossMonthlySatang: b(50_000),
      netMonthlySatang: 0,
      bonus: months(1.25, 48_000),
      taxChoice: auto,
    })
    expect([value(r.netSalary), value(r.grossBonus), value(r.priorAnnual)]).toEqual([
      0, 60_000, 600_000,
    ])
  })
  test('T09 half satang rounds up', () => {
    const r = run({ bonus: fixed(0.01), taxChoice: percent(5_000) })
    expect([value(r.bonusTax), value(r.netBonus)]).toEqual([0.01, 0])
  })
  test('T10 confirmed zero base', () => {
    const r = run(annual(0, 10_000))
    expect([value(r.bonusTax), value(r.netBonus)]).toEqual([0, 10_000])
  })
})

describe('acceptance criteria', () => {
  test('AC01', () => {
    const r = run(annual(640_000, 100_000, 60_000))
    expect(taxableSatang(b(640_000), b(60_000), rule)).toBe(b(480_000))
    expect(taxableSatang(b(740_000), b(60_000), rule)).toBe(b(580_000))
    expect([value(r.bonusTax), value(r.netBonus), r.effectiveRateBps]).toEqual([
      14_000, 86_000, 1_400,
    ])
  })
  test('AC02', () => {
    expect(taxableSatang(b(180_000), b(60_000), rule)).toBe(b(30_000))
    expect(taxableSatang(b(380_000), b(60_000), rule)).toBe(b(220_000))
    expect(value(run(annual(180_000, 200_000, 60_000)).bonusTax)).toBe(3_500)
  })
  test('AC03', () => {
    const salary: Income = { grossMonthlySatang: b(50_000), bonus: months(2), taxChoice: auto }
    expect(run(salary).bonusTax).toEqual(run(annual(600_000, 100_000)).bonusTax)
    expect(value(run({ ...salary, taxChoice: percent(1_000) }).netBonus)).toBe(90_000)
  })
  test('AC05', () => {
    expect(money({ ...net3, taxChoice: percent(1_000) })).toEqual([
      50_000, 15_000, 135_000, 185_000,
    ])
  })
  test('AC11 company basis changes only the bonus', () => {
    const base: Income = {
      netMonthlySatang: b(50_000),
      grossMonthlySatang: b(55_000),
      bonus: months(3, 48_000),
      taxChoice: auto,
    }
    const before = run(base)
    const after = run({ ...base, bonus: months(3, 55_000) })
    expect([value(before.grossBonus), value(after.grossBonus)]).toEqual([144_000, 165_000])
    for (const r of [before, after])
      expect([value(r.netSalary), value(r.priorAnnual)]).toEqual([50_000, 660_000])
  })
  test('AC12 switching the choice keeps deductions', () => {
    const income = annual(640_000, 100_000, 80_000)
    const taxes = [auto, percent(1_000), amount(9_000), auto].map((taxChoice) =>
      value(run({ ...income, taxChoice }).bonusTax),
    )
    expect(taxes).toEqual([13_000, 10_000, 9_000, 13_000])
    expect(income.deductionsSatang).toBe(b(80_000))
  })
})

describe('brackets', () => {
  const tax = (satang: number) => progressiveTaxSatang(satang, rule)!
  test.each([
    [150_000, 0, 0, 5],
    [300_000, 7_500, 5, 10],
    [500_000, 27_500, 10, 15],
    [750_000, 65_000, 15, 20],
    [1_000_000, 115_000, 20, 25],
    [2_000_000, 365_000, 25, 30],
    [5_000_000, 1_265_000, 30, 35],
  ])('edge %i', (edge, total, below, above) => {
    expect(tax(b(edge))).toBe(b(total))
    // One satang either side moves the tax by less than a satang before rounding.
    for (const step of [-1, 1])
      expect(Math.abs(tax(b(edge) + step) - b(total))).toBeLessThanOrEqual(1)
    expect(tax(b(edge - 100))).toBe(b(total - below))
    expect(tax(b(edge + 100))).toBe(b(total + above))
  })
  test('cumulative tax never falls as the base grows', () => {
    let previous = 0
    const points = Array.from({ length: 6_001 }, (_, i) => b(i * 1_000))
    for (const edge of rule.brackets.flatMap((x) => x.upToSatang ?? []))
      for (let step = -200; step <= 200; step++) points.push(edge + step)
    for (const point of points.sort((x, y) => x - y)) {
      expect(tax(point)).toBeGreaterThanOrEqual(previous)
      previous = tax(point)
    }
  })
  test('deductions above income leave no taxable base', () => {
    expect(taxableSatang(b(100_000), b(500_000), rule)).toBe(0)
  })
})

describe('missing and unusable data', () => {
  const max = Number.MAX_SAFE_INTEGER
  test('months bonus without any basis', () => {
    const r = run({ annualBeforeBonusSatang: b(600_000), bonus: months(2), taxChoice: auto })
    for (const result of [r.grossBonus, r.bonusTax, r.netBonus])
      expect(value(result)).toBe('missing-bonus-basis')
    expect(r.effectiveRateBps).toBeNull()
    expect(value(r.totalIncoming)).toBe('missing-salary')
  })
  test('nothing known is never zero', () => {
    const r = run({ bonus: months(1), taxChoice: auto })
    for (const result of [r.netSalary, r.grossBonus, r.priorAnnual, r.bonusTax, r.netBonus])
      expect(result.known).toBe(false)
  })
  test('salary estimate below zero asks for the real net', () => {
    const r = run({
      grossMonthlySatang: b(1_000),
      annualBeforeBonusSatang: b(5_000_000),
      bonus: fixed(0),
      taxChoice: auto,
    })
    expect(value(r.netSalary)).toBe('salary-estimate-invalid')
    expect(value(r.totalIncoming)).toBe('salary-estimate-invalid')
  })
  test('overflow is reported', () => {
    const big = run({ grossMonthlySatang: max, bonus: months(2), taxChoice: auto })
    for (const result of [big.priorAnnual, big.grossBonus, big.netSalary, big.bonusTax])
      expect(value(result)).toBe('overflow')
    const sum = run({ netMonthlySatang: max, bonus: fixed(1), taxChoice: percent(0) })
    expect(value(sum.totalIncoming)).toBe('overflow')
    const total = run({ annualBeforeBonusSatang: max, bonus: fixed(1), taxChoice: auto })
    expect(value(total.bonusTax)).toBe('overflow')
  })
  test('a manual choice with entered net needs no rule', () => {
    const r = run({ ...net3, taxChoice: percent(1_000) }, 2599, 'th-unknown')
    expect(r.taxRuleId).toBeNull()
    expect(value(r.totalIncoming)).toBe(185_000)
    expect(r.notes).toEqual(['net-used-as-base'])
  })
  test('input is not modified', () => {
    const income = structuredClone(net3)
    run(income)
    expect(income).toEqual(net3)
  })
})

describe('review follow-up', () => {
  const gross: Income = {
    grossMonthlySatang: b(50_000),
    bonus: months(2),
    taxChoice: percent(1_000),
  }
  test('percent choice still estimates salary with the rule and its notes', () => {
    const r = run(gross)
    expect(value(r.netSalary)).toBe(47_708.33)
    expect(r.taxRuleId).toBe(rule.id)
    expect(r.notes).toEqual(
      expect.arrayContaining([
        'deductions-not-included',
        'salary-estimate-excludes-other-deductions',
      ]),
    )
  })
  test('yearly tax rounds half a satang up', () => {
    expect(annualTaxSatang(25_000_010, 0, rule)).toBe(1)
  })
  test('deductions reach the salary estimate', () => {
    const r = run({ ...gross, deductionsSatang: b(10_000) })
    expect(r.netSalary).toMatchObject({ satang: 4_779_167 })
  })
  test('baht tax equal to the bonus leaves zero', () => {
    const r = run({ bonus: fixed(100_000), taxChoice: amount(100_000) })
    expect([value(r.bonusTax), value(r.netBonus)]).toEqual([100_000, 0])
  })
  test('entered salary with automatic tax makes an estimated total', () => {
    expect(run(net3).totalIncoming).toMatchObject({ source: 'estimated' })
  })
  test('an unvalidated rate above 100% gives no negative bonus', () => {
    const r = run({ ...net3, taxChoice: percent(20_000) })
    for (const result of [r.bonusTax, r.netBonus, r.totalIncoming])
      expect(value(result)).toBe('deduction-exceeds-bonus')
    expect(r.effectiveRateBps).toBeNull()
  })
})
