// Types come from the Zod schemas so that code and stored data cannot drift apart.
import type { z } from 'zod'
import type * as schema from './schema.js'

export type IconId = (typeof schema.ICON_IDS)[number]
export type Category = (typeof schema.CATEGORIES)[number]
export type Priority = (typeof schema.PRIORITIES)[number]

export type Income = z.infer<typeof schema.incomeSchema>
export type DraftIncome = z.infer<typeof schema.draftIncomeSchema>
export type Bonus = Income['bonus']
export type TaxChoice = Income['taxChoice']
export type Expense = z.infer<typeof schema.expenseSchema>
export type DraftExpense = z.infer<typeof schema.draftExpenseSchema>
export type PlanContent = z.infer<typeof schema.planContentSchema>
export type DraftPlan = z.infer<typeof schema.draftPlanSchema>
export type Plan = z.infer<typeof schema.planSchema>
export type Draft = z.infer<typeof schema.draftSchema>
export type DraftSlot = Draft['slot']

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
