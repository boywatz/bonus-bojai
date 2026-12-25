import { execFileSync } from 'node:child_process'
import { expect, test } from 'vitest'
import { bonusGrossSatang, validateDraft, validatePlan } from '../../packages/core/src/index.js'
import { content, futurePlan, newDraft, plan, planDraft } from '../fakes/fixtures.js'

const codes = (input: unknown) => {
  const result = validatePlan(input)
  return result.ok ? [] : result.issues.map((issue) => issue.code)
}
type Change = (value: ReturnType<typeof plan>) => void
const changed = (change: Change) => {
  const value = plan()
  change(value)
  return value
}
const loose = (value: object) => value as Record<string, unknown>

test('a valid plan and both draft kinds pass', () => {
  expect(validatePlan(plan()).ok).toBe(true)
  expect(validateDraft(newDraft()).ok).toBe(true)
  expect(validateDraft(planDraft(plan())).ok).toBe(true)
})

test('the source is never edited and the result is a copy', () => {
  const source = changed((p) => (p.name = '  ชื่อมีช่องว่าง  '))
  const before = structuredClone(source)
  const result = validatePlan(source)
  expect(source).toEqual(before)
  expect(result.ok && result.value.name).toBe('ชื่อมีช่องว่าง')
  expect(result.ok && result.value.expenses[0]).not.toBe(source.expenses[0])
})

test('a draft keeps typed spaces that a saved plan trims', () => {
  const draft = newDraft()
  draft.payload.name = 'ทริป '
  const result = validateDraft(draft)
  expect(result.ok && result.value.payload.name).toBe('ทริป ')
})

test('rejects unknown keys at every level, including prototype keys', () => {
  for (const change of [
    (p) => (loose(p)['extra'] = 1),
    (p) => (loose(p.income)['extra'] = 1),
    (p) => (loose(p.income.bonus)['amountSatang'] = 1),
    (p) => (loose(p.expenses[0]!)['iconUrl'] = 'x'),
  ] satisfies Change[])
    expect(codes(changed(change))).toContain('unknown-key')
  const polluted = JSON.parse(
    JSON.stringify(plan()).replace('{', '{"__proto__":{"admin":true},'),
  ) as unknown
  expect(codes(polluted)).toContain('unknown-key')
  expect(codes(Object.assign(Object.create({ hidden: 1 }) as object, plan()))).toEqual(['type'])
})

test('rejects markup as an icon or id, bad names and repeated ids', () => {
  const markup = '<img src=x onerror=alert(1)>'
  expect(codes(changed((p) => (loose(p.expenses[0]!)['iconId'] = markup)))).toContain('format')
  expect(codes(changed((p) => (p.id = markup)))).toContain('format')
  expect(codes(changed((p) => (p.expenses[1]!.id = 'e1')))).toContain('duplicate')
  expect(codes(changed((p) => (p.name = '   ')))).toContain('range')
  expect(codes(changed((p) => (p.name = 'a\u0007')))).toContain('format')
  expect(codes(changed((p) => (p.name = 'ก'.repeat(101))))).toContain('range')
  expect(codes(changed((p) => (p.name = 'a'.repeat(10_000))))).toContain('too-large')
  // Markup in a name is plain text; the UI escapes it.
  expect(validatePlan(changed((p) => (p.name = markup))).ok).toBe(true)
})

test('rejects unsafe numbers, malformed values and oversized lists', () => {
  for (const bad of [-1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, '1', null, undefined])
    expect(validatePlan(changed((p) => (loose(p.income)['netMonthlySatang'] = bad))).ok).toBe(false)
  expect(codes(changed((p) => (p.updatedAt = '2026-02-30T00:00:00.000Z')))).toContain('format')
  for (const form of ['25/12/2026', '2026-12-25T08:00:00Z'])
    expect(codes(changed((p) => (p.updatedAt = form)))).toContain('format')
  const many = Array.from({ length: 1000 }, (_, n) => ({ ...content().expenses[0]!, id: 'r' + n }))
  expect(codes(changed((p) => (p.expenses = many)))).toEqual([])
  const endless = changed((p) => (p.expenses.length = 2 ** 32 - 1))
  expect(codes(endless)).toEqual(['type'])
  const sparse = changed((p) => (p.expenses.length = 3))
  expect(validatePlan(sparse).ok).toBe(false)
  for (const bad of [null, [], 'plan', 1]) expect(codes(bad)).toEqual(['type'])
})

test('rejects a total that overflows', () => {
  const huge = changed((p) => {
    for (const row of p.expenses) row.amountSatang = Number.MAX_SAFE_INTEGER
  })
  expect(codes(huge)).toContain('range')
})

test('rejects symbol keys, nested class instances and values that do not end', () => {
  expect(codes(changed((p) => Object.assign(p.income, { [Symbol('s')]: 1 })))).toEqual([
    'unknown-key',
  ])
  const inherited = changed((p) => (p.income = Object.create(p.income) as typeof p.income))
  expect(codes(inherited)).toEqual(['type'])
  const cycle = changed((p) => (loose(p)['self'] = p))
  expect(codes(cycle)).toContain('type')
})

test('a hugely damaged record is reported instead of thrown', () => {
  for (const size of [10_000, 30_000, 200_000]) {
    const damaged = { ...plan(), expenses: Array.from({ length: size }, () => ({})) }
    expect(validatePlan(damaged).ok).toBe(false)
  }
})

test('validation needs no code generation, as the app CSP requires', () => {
  // Zod hides a blocked probe, so watch for any attempt to build code.
  const script = `
    let built = false
    const watch = () => ((built = true), () => {})
    globalThis.Function = new Proxy(Function, { construct: watch, apply: watch })
    const core = await import('@bonus/core')
    const { ok } = core.validatePlan(${JSON.stringify(plan())})
    process.stdout.write(JSON.stringify({ ok, built }))
  `
  const output = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
    cwd: 'apps/web',
    encoding: 'utf8',
  })
  expect(JSON.parse(output)).toEqual({ ok: true, built: false })
})

test('a future version reads as unsupported', () => {
  expect(codes(futurePlan('later'))).toContain('unsupported-version')
})

test('AC13 optional expense fields never affect the amount', () => {
  const value = changed((p) =>
    Object.assign(p.expenses[0]!, { category: 'fun', priority: 'nice', sliderMaxSatang: 1 }),
  )
  const result = validatePlan(value)
  expect(result.ok && result.value.expenses[0]?.amountSatang).toBe(2_000_000)
})

test('AC11 the company basis changes the bonus without changing salary', () => {
  const income = plan().income
  income.netMonthlySatang = 5_000_000
  income.grossMonthlySatang = 5_500_000
  income.bonus = { kind: 'months', hundredths: 300, basisSatang: 4_800_000 }
  expect(bonusGrossSatang({ ...income, bonus: income.bonus })).toBe(14_400_000)
  income.bonus = { kind: 'months', hundredths: 300 }
  expect(bonusGrossSatang({ ...income, bonus: income.bonus })).toBe(16_500_000)
  expect(income.netMonthlySatang).toBe(5_000_000)
})

test('AC03 AC12 saved plans enforce rules that span fields', () => {
  const tooMuch = changed((p) => {
    p.income.bonus = { kind: 'fixed', amountSatang: 100 }
    p.income.taxChoice = { kind: 'amount', amountSatang: 101 }
  })
  expect(codes(tooMuch)).toEqual(['invariant'])
  const noBasis = changed((p) => delete p.income.netMonthlySatang)
  expect(codes(noBasis)).toEqual(['invariant', 'invariant'])
  const noIncomeBase = changed((p) => {
    delete p.income.netMonthlySatang
    p.income.bonus = { kind: 'fixed', amountSatang: 100 }
  })
  expect(codes(noIncomeBase)).toEqual(['invariant'])
  const unknownSalary = changed((p) => {
    p.includeSalary = true
    delete p.income.netMonthlySatang
    p.income.annualBeforeBonusSatang = 0
    p.income.bonus = { kind: 'fixed', amountSatang: 100 }
  })
  expect(codes(unknownSalary)).toEqual(['invariant'])
  expect(codes(changed((p) => (p.taxRuleId = null)))).toEqual(['invariant'])
  const manual = changed((p) => {
    p.taxRuleId = null
    p.income.taxChoice = { kind: 'percent', rateBps: 10_000 }
  })
  expect(codes(manual)).toEqual([])
  expect(
    codes(changed((p) => (p.income.taxChoice = { kind: 'percent', rateBps: 10_001 }))),
  ).toEqual(['range'])
})

test('a draft keeps values that block Save, but not malformed ones', () => {
  const draft = planDraft(plan())
  draft.payload.income.bonus = { kind: 'fixed', amountSatang: 1 }
  draft.payload.income.taxChoice = { kind: 'amount', amountSatang: 2 }
  expect(validateDraft(draft).ok).toBe(true)
  expect(validateDraft({ ...draft, baseRevision: null }).ok).toBe(false)
  expect(validateDraft({ ...draft, slot: 'another' }).ok).toBe(false)
  expect(validateDraft({ ...newDraft(), baseRevision: 1 }).ok).toBe(false)
  expect(validateDraft({ ...draft, payload: { ...draft.payload, extra: 1 } }).ok).toBe(false)
})
