// Signatures reserved by W02. W04 adds its functions in this folder.
import type { Expense } from '../plan/types.js'

export type BudgetInput = {
  netBonusSatang: number
  /** Null when the salary is unknown. It is never assumed to be zero. */
  netSalarySatang: number | null
  includeSalary: boolean
  expenses: readonly Pick<Expense, 'enabled' | 'amountSatang'>[]
}
export type BudgetResult =
  | {
      ok: true
      startingSatang: number
      spentSatang: number
      /** Negative when spending exceeds the budget. */
      remainingSatang: number
      shortfallSatang: number
    }
  | { ok: false; reason: 'salary-unknown' | 'invalid-input' | 'overflow' }
export type CalculateBudget = (input: BudgetInput) => BudgetResult
