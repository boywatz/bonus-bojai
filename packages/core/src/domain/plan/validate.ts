// Strict validation of untrusted records. Returns a fresh copy and never edits the source.
import { isSafeAmount, sumAmounts, BPS_SCALE } from '../money/index.js'
import { bonusGrossSatang } from './bonus-gross.js'
import {
  CATEGORIES,
  ICON_IDS,
  MAX_EXPENSES,
  NAME_MAX_CODE_POINTS,
  PRIORITIES,
  SCHEMA_VERSION,
} from './types.js'
import type { Draft, DraftPlan, Issue, IssueCode, Plan, Validation } from './types.js'

type Check = (value: unknown, path: string, issues: Issue[]) => unknown
type Field = { check: Check; optional: boolean }

const invalid = Symbol('invalid')
function fail(issues: Issue[], path: string, code: IssueCode) {
  issues.push({ path, code })
  return invalid
}
const required = (check: Check): Field => ({ check, optional: false })
const optional = (check: Check): Field => ({ check, optional: true })

function record(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false
  const prototype: unknown = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

function object(fields: Record<string, Field>): Check {
  return (value, path, issues) => {
    if (!record(value)) return fail(issues, path, 'type')
    const before = issues.length
    for (const key of Reflect.ownKeys(value))
      if (typeof key !== 'string' || !Object.hasOwn(fields, key))
        fail(issues, path + '.' + String(key), 'unknown-key')
    const copy: Record<string, unknown> = {}
    for (const [key, field] of Object.entries(fields)) {
      if (Object.hasOwn(value, key)) copy[key] = field.check(value[key], path + '.' + key, issues)
      else if (!field.optional) fail(issues, path + '.' + key, 'missing')
    }
    return issues.length === before ? copy : invalid
  }
}

function union(variants: Record<string, Check>): Check {
  return (value, path, issues) => {
    if (!record(value)) return fail(issues, path, 'type')
    const kind = value['kind']
    const variant =
      typeof kind === 'string' && Object.hasOwn(variants, kind) ? variants[kind] : undefined
    return variant ? variant(value, path, issues) : fail(issues, path + '.kind', 'format')
  }
}

const literal =
  (expected: unknown): Check =>
  (value, path, issues) =>
    value === expected ? value : fail(issues, path, 'format')

const oneOf =
  (allowed: readonly string[]): Check =>
  (value, path, issues) =>
    typeof value === 'string' && allowed.includes(value) ? value : fail(issues, path, 'format')

const nullable =
  (check: Check): Check =>
  (value, path, issues) =>
    value === null ? null : check(value, path, issues)

const integer =
  (min: number, max = Number.MAX_SAFE_INTEGER): Check =>
  (value, path, issues) => {
    if (typeof value !== 'number') return fail(issues, path, 'type')
    return Number.isSafeInteger(value) && value >= min && value <= max
      ? value
      : fail(issues, path, 'range')
  }
const amount = integer(0)

const boolean: Check = (value, path, issues) =>
  typeof value === 'boolean' ? value : fail(issues, path, 'type')

const id: Check = (value, path, issues) =>
  typeof value === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(value) && value !== 'new'
    ? value
    : fail(issues, path, 'format')

const text =
  (min: number, keepSpaces: boolean): Check =>
  (value, path, issues) => {
    if (typeof value !== 'string') return fail(issues, path, 'type')
    // Reject oversized input before walking its code points.
    if (value.length > NAME_MAX_CODE_POINTS * 4) return fail(issues, path, 'too-large')
    if (/\p{Cc}/u.test(value)) return fail(issues, path, 'format')
    const trimmed = value.trim()
    const length = Array.from(trimmed).length
    if (length < min || length > NAME_MAX_CODE_POINTS) return fail(issues, path, 'range')
    // A draft restores exactly what was typed.
    return keepSpaces ? value : trimmed
  }

const timestamp: Check = (value, path, issues) => {
  const match =
    typeof value === 'string'
      ? /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})\.\d{3}Z$/.exec(value)
      : null
  if (!match) return fail(issues, path, 'format')
  const [year = 0, month = 0, day = 0, hour = 0, minute = 0, second = 0] = match
    .slice(1)
    .map(Number)
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] ?? 0
  return day >= 1 && day <= days && hour < 24 && minute < 60 && second < 60
    ? value
    : fail(issues, path, 'range')
}

const version: Check = (value, path, issues) => {
  if (value === SCHEMA_VERSION) return value
  const future = typeof value === 'number' && value > SCHEMA_VERSION
  return fail(issues, path, future ? 'unsupported-version' : 'format')
}

const bonus = union({
  fixed: object({ kind: required(literal('fixed')), amountSatang: required(amount) }),
  months: object({
    kind: required(literal('months')),
    hundredths: required(amount),
    basisSatang: optional(amount),
  }),
})

const taxChoice = union({
  auto: object({ kind: required(literal('auto')) }),
  percent: object({ kind: required(literal('percent')), rateBps: required(integer(0, BPS_SCALE)) }),
  amount: object({ kind: required(literal('amount')), amountSatang: required(amount) }),
})

function content(draft: boolean): Record<string, Field> {
  const needed = draft ? optional : required
  const expense = object({
    id: required(id),
    name: required(text(draft ? 0 : 1, draft)),
    amountSatang: needed(amount),
    enabled: required(boolean),
    iconId: optional(oneOf(ICON_IDS)),
    category: optional(oneOf(CATEGORIES)),
    priority: optional(oneOf(PRIORITIES)),
    sliderMaxSatang: optional(amount),
  })
  const expenses: Check = (value, path, issues) => {
    if (!Array.isArray(value)) return fail(issues, path, 'type')
    if (value.length > MAX_EXPENSES) return fail(issues, path, 'too-large')
    const before = issues.length
    const ids = new Set<unknown>()
    const copy = Array.from(value, (item: unknown, index) => {
      const row = expense(item, path + '.' + index, issues)
      if (record(row)) {
        if (ids.has(row['id'])) fail(issues, path + '.' + index + '.id', 'duplicate')
        ids.add(row['id'])
      }
      return row
    })
    return issues.length === before ? copy : invalid
  }
  return {
    id: required(id),
    name: required(text(draft ? 0 : 1, draft)),
    payoutMonth: needed(integer(1, 12)),
    payoutYearBE: required(integer(2500, 2699)),
    taxRuleId: required(nullable(id)),
    includeSalary: required(boolean),
    income: required(
      object({
        netMonthlySatang: optional(amount),
        grossMonthlySatang: optional(amount),
        annualBeforeBonusSatang: optional(amount),
        deductionsSatang: optional(amount),
        bonus: needed(bonus),
        taxChoice: required(taxChoice),
      }),
    ),
    expenses: required(expenses),
  }
}

const planShape = object({
  schemaVersion: required(version),
  revision: required(integer(1)),
  updatedAt: required(timestamp),
  ...content(false),
})

const draftShape = object({
  schemaVersion: required(version),
  draftId: required(id),
  draftRevision: required(integer(1)),
  slot: required((value, path, issues) => (value === 'new' ? value : id(value, path, issues))),
  baseRevision: required(nullable(integer(1))),
  updatedAt: required(timestamp),
  payload: required(object(content(true))),
})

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

export function validatePlan(input: unknown): Validation<Plan> {
  const issues: Issue[] = []
  const value = planShape(input, '$', issues)
  if (issues.length) return { ok: false, issues }
  const plan = value as Plan
  const broken = invariants(plan)
  return broken.length ? { ok: false, issues: broken } : { ok: true, value: plan }
}

export function validateDraft(input: unknown): Validation<Draft> {
  const issues: Issue[] = []
  const value = draftShape(input, '$', issues)
  if (issues.length) return { ok: false, issues }
  const draft = value as Draft
  const payload: DraftPlan = draft.payload
  const fresh = draft.slot === 'new'
  if (fresh !== (draft.baseRevision === null)) fail(issues, '$.baseRevision', 'invariant')
  if (!fresh && payload.id !== draft.slot) fail(issues, '$.payload.id', 'invariant')
  return issues.length ? { ok: false, issues } : { ok: true, value: draft }
}
