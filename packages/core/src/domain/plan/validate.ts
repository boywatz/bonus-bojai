// Validation of untrusted records. Returns a fresh copy and never edits the source.
import type { z } from 'zod'
import { isSafeAmount, sumAmounts } from '../money/index.js'
import { bonusGrossSatang } from './bonus-gross.js'
import { draftSchema, planSchema, SCHEMA_VERSION } from './schema.js'
import type { Draft, DraftPlan, Issue, IssueCode, Plan, Validation } from './types.js'

function fail(issues: Issue[], path: string, code: IssueCode) {
  issues.push({ path, code })
}

/**
 * Zod reads inherited properties and ignores symbol keys, so reject anything that is not
 * plain stored data before parsing. No stored shape is nested deeper than a few levels.
 */
function screen(value: unknown, path: string, issues: Issue[], depth = 0): void {
  if (typeof value !== 'object' || value === null) return
  const list = Array.isArray(value)
  const prototype: unknown = Object.getPrototypeOf(value)
  const plain = list || prototype === Object.prototype || prototype === null
  // A sparse array would make parsing walk every missing index.
  if (!plain || depth > 5 || (list && Object.keys(value).length !== value.length))
    return fail(issues, path, 'type')
  for (const key of Reflect.ownKeys(value)) {
    if (list && key === 'length') continue
    if (typeof key !== 'string' || key === '__proto__')
      fail(issues, path + '.' + String(key), 'unknown-key')
    else screen((value as Record<string, unknown>)[key], path + '.' + key, issues, depth + 1)
  }
}

function present(input: unknown, path: readonly PropertyKey[]) {
  let value = input
  for (const key of path) {
    if (typeof value !== 'object' || value === null || !Object.hasOwn(value, key)) return false
    value = (value as Record<PropertyKey, unknown>)[key]
  }
  return true
}

function translate(input: unknown, error: z.ZodError): Issue[] {
  return error.issues.flatMap((found): Issue[] => {
    const path = ['$', ...found.path.map(String)].join('.')
    if (found.code === 'unrecognized_keys')
      return found.keys.map((key) => ({ path: path + '.' + key, code: 'unknown-key' }))
    if (!present(input, found.path)) return [{ path, code: 'missing' }]
    if (path === '$.schemaVersion') {
      const version = (input as { schemaVersion: unknown }).schemaVersion
      const future = typeof version === 'number' && version > SCHEMA_VERSION
      return [{ path, code: future ? 'unsupported-version' : 'format' }]
    }
    if (found.code === 'custom') return [{ path, code: found.params?.['issue'] ?? 'format' }]
    if (found.code === 'too_big' || found.code === 'too_small') return [{ path, code: 'range' }]
    if (found.code === 'invalid_type') return [{ path, code: 'type' }]
    return [{ path, code: 'format' }]
  })
}

function inspect<T>(schema: z.ZodType<T>, input: unknown): Validation<T> {
  const issues: Issue[] = []
  screen(input, '$', issues)
  if (issues.length) return { ok: false, issues }
  const result = schema.safeParse(input)
  return result.success
    ? { ok: true, value: result.data }
    : { ok: false, issues: translate(input, result.error) }
}

/** Rules that span fields. Only saved plans must satisfy them; drafts may be mid-edit. */
function invariants(plan: Plan): Issue[] {
  const issues: Issue[] = []
  const income = plan.income
  const gross = bonusGrossSatang(income)
  if (gross === null) fail(issues, '$.income.bonus', 'invariant')
  else if (income.taxChoice.kind === 'amount' && income.taxChoice.amountSatang > gross)
    fail(issues, '$.income.taxChoice.amountSatang', 'invariant')
  const net = income.netMonthlySatang
  if (plan.includeSalary && net === undefined && income.grossMonthlySatang === undefined)
    fail(issues, '$.includeSalary', 'invariant')
  const hasIncomeBase = [
    income.annualBeforeBonusSatang,
    income.grossMonthlySatang,
    income.netMonthlySatang,
  ].some((base) => base !== undefined)
  if (income.taxChoice.kind === 'auto' && !hasIncomeBase)
    fail(issues, '$.income.taxChoice', 'invariant')
  const estimatesSalary = plan.includeSalary && net === undefined
  if ((income.taxChoice.kind === 'auto' || estimatesSalary) && plan.taxRuleId === null)
    fail(issues, '$.taxRuleId', 'invariant')
  const amounts = plan.expenses.map((expense) => expense.amountSatang)
  if (!amounts.every(isSafeAmount) || sumAmounts(amounts) === null)
    fail(issues, '$.expenses', 'range')
  return issues
}

/** Every read must report a bad record. A hugely damaged one can exhaust the call stack. */
function parse<T>(schema: z.ZodType<T>, input: unknown): Validation<T> {
  try {
    return inspect(schema, input)
  } catch {
    return { ok: false, issues: [{ path: '$', code: 'too-large' }] }
  }
}

export function validatePlan(input: unknown): Validation<Plan> {
  const parsed = parse(planSchema, input)
  if (!parsed.ok) return parsed
  const broken = invariants(parsed.value)
  return broken.length ? { ok: false, issues: broken } : parsed
}

export function validateDraft(input: unknown): Validation<Draft> {
  const parsed = parse(draftSchema, input)
  if (!parsed.ok) return parsed
  const issues: Issue[] = []
  const draft = parsed.value
  const payload: DraftPlan = draft.payload
  const fresh = draft.slot === 'new'
  if (fresh !== (draft.baseRevision === null)) fail(issues, '$.baseRevision', 'invariant')
  if (!fresh && payload.id !== draft.slot) fail(issues, '$.payload.id', 'invariant')
  return issues.length ? { ok: false, issues } : parsed
}
