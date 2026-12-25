// Signatures reserved by W02. W03 adds its functions in this folder.
import type { Income } from '../plan/types.js'

export type AmountSource = 'entered' | 'derived' | 'estimated' | 'from-gross' | 'from-net'
export type MissingReason =
  | 'missing-salary'
  | 'missing-income-base'
  | 'missing-bonus-basis'
  | 'unsupported-year'
  | 'deduction-exceeds-bonus'
  | 'salary-estimate-invalid'
  | 'overflow'
export type Amount =
  { known: true; satang: number; source: AmountSource } | { known: false; reason: MissingReason }
export type AssumptionNote =
  'net-used-as-base' | 'deductions-not-included' | 'salary-estimate-excludes-other-deductions'

export type IncomeEstimateInput = {
  income: Income
  payoutYearBE: number
  /** The rule saved with the plan. Null lets the estimator pick the rule for the year. */
  taxRuleId: string | null
}
export type IncomeEstimate = {
  taxRuleId: string | null
  netSalary: Amount
  grossBonus: Amount
  priorAnnual: Amount
  bonusTax: Amount
  netBonus: Amount
  totalIncoming: Amount
  effectiveRateBps: number | null
  notes: AssumptionNote[]
}
export type EstimateIncome = (input: IncomeEstimateInput) => IncomeEstimate
