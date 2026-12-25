export const SCHEMA_VERSION = 1
export const MAX_PLANS = 5
/** Size guard applied before reading a list. Proposed with W02 and awaiting owner review. */
export const MAX_EXPENSES = 200
export const NAME_MAX_CODE_POINTS = 100

export const ICON_IDS = ['home', 'pig', 'plane', 'game', 'cat', 'gift'] as const
export const DEFAULT_ICON_ID = 'pig'
export const CATEGORIES = [
  'home',
  'travel',
  'fun',
  'tax',
  'savings',
  'investment',
  'other',
] as const
export const PRIORITIES = ['must', 'should', 'nice'] as const

export type IconId = (typeof ICON_IDS)[number]
export type Category = (typeof CATEGORIES)[number]
export type Priority = (typeof PRIORITIES)[number]

export type Bonus =
  | { kind: 'fixed'; amountSatang: number }
  | { kind: 'months'; hundredths: number; basisSatang?: number }

export type TaxChoice =
  { kind: 'auto' } | { kind: 'percent'; rateBps: number } | { kind: 'amount'; amountSatang: number }

/** An absent optional field means "not known", which is never the same as zero. */
export type Income = {
  netMonthlySatang?: number
  grossMonthlySatang?: number
  annualBeforeBonusSatang?: number
  deductionsSatang?: number
  bonus: Bonus
  taxChoice: TaxChoice
}

export type Expense = {
  id: string
  name: string
  amountSatang: number
  enabled: boolean
  iconId?: IconId
  category?: Category
  priority?: Priority
  sliderMaxSatang?: number
}

export type PlanContent = {
  id: string
  name: string
  payoutMonth: number
  payoutYearBE: number
  taxRuleId: string | null
  includeSalary: boolean
  income: Income
  expenses: Expense[]
}

export type Plan = PlanContent & {
  schemaVersion: typeof SCHEMA_VERSION
  revision: number
  updatedAt: string
}

export type DraftExpense = Omit<Expense, 'amountSatang'> & { amountSatang?: number }
export type DraftIncome = Omit<Income, 'bonus'> & { bonus?: Bonus }

/** A plan in progress: required fields may still be missing and names may be empty. */
export type DraftPlan = Omit<PlanContent, 'payoutMonth' | 'income' | 'expenses'> & {
  payoutMonth?: number
  income: DraftIncome
  expenses: DraftExpense[]
}

/** 'new' holds the single draft of a plan or copy that has never been saved. */
export type DraftSlot = 'new' | (string & {})

export type Draft = {
  schemaVersion: typeof SCHEMA_VERSION
  draftId: string
  draftRevision: number
  slot: DraftSlot
  baseRevision: number | null
  updatedAt: string
  payload: DraftPlan
}

export type IssueCode =
  | 'type'
  | 'unknown-key'
  | 'missing'
  | 'range'
  | 'format'
  | 'duplicate'
  | 'too-large'
  | 'unsupported-version'
  | 'invariant'

export type Issue = { path: string; code: IssueCode }
export type Validation<T> = { ok: true; value: T } | { ok: false; issues: Issue[] }
