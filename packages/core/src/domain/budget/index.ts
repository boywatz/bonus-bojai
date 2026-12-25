// Signatures reserved by W02. W04 adds its functions in this folder.
import { BPS_SCALE, isSafeAmount, mulDivHalfUp, sumAmounts } from '../money/index.js'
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

export const calculateBudget: CalculateBudget = (input) => {
  if (!isBudgetInput(input)) return { ok: false, reason: 'invalid-input' }
  const { netBonusSatang, netSalarySatang, includeSalary, expenses } = input

  let salarySatang = 0
  if (includeSalary) {
    if (netSalarySatang === null) return { ok: false, reason: 'salary-unknown' }
    salarySatang = netSalarySatang
  }
  const startingSatang = sumAmounts([netBonusSatang, salarySatang])
  const spentSatang = sumAmounts(expenses.filter((e) => e.enabled).map((e) => e.amountSatang))
  if (startingSatang === null || spentSatang === null) return { ok: false, reason: 'overflow' }

  // Both sides are non-negative safe integers, so the signed difference stays exact.
  const remainingSatang = startingSatang - spentSatang
  return {
    ok: true,
    startingSatang,
    spentSatang,
    remainingSatang,
    shortfallSatang: Math.max(0, -remainingSatang),
  }
}

/**
 * Share of the starting budget in bps, for drawing. It exceeds 10000 when over budget.
 * Null when the budget is zero or an amount is unusable.
 */
export const budgetShareBps = (partSatang: number, startingSatang: number) =>
  mulDivHalfUp(partSatang, BPS_SCALE, startingSatang)

const MIN_AUTO_SLIDER_END_SATANG = 100

export type SliderEndInput = {
  amountSatang: number
  /** From calculateBudget. Null when it could not be worked out. */
  startingSatang: number | null
  sliderMaxSatang?: number
  heldEndSatang?: number
}

/**
 * Upper end of an expense slider, which starts at zero (CR-002). Without a ceiling it runs to
 * the starting budget. Pass the previous result as heldEndSatang so the range does not shrink
 * while dragging, and leave it out when the budget or the ceiling changes.
 * The amount itself is never clipped. Null when an input is unusable.
 */
export function sliderEndSatang(input: SliderEndInput): number | null {
  if (!isRecord(input)) return null
  const { amountSatang, startingSatang, sliderMaxSatang, heldEndSatang } = input
  if (startingSatang !== null && !isSafeAmount(startingSatang)) return null
  const baseSatang =
    sliderMaxSatang ?? Math.max(startingSatang ?? amountSatang, MIN_AUTO_SLIDER_END_SATANG)
  const values = [amountSatang, baseSatang, heldEndSatang ?? 0]
  return values.every(isSafeAmount) ? Math.max(...values) : null
}

/** Callers may hand over unchecked data, so the shape is verified at run time. */
function isBudgetInput(input: unknown): input is BudgetInput {
  if (!isRecord(input)) return false
  const { netBonusSatang, netSalarySatang, includeSalary, expenses } = input
  return (
    isSafeAmount(netBonusSatang) &&
    (netSalarySatang === null || isSafeAmount(netSalarySatang)) &&
    typeof includeSalary === 'boolean' &&
    Array.isArray(expenses) &&
    // Array.from turns holes into undefined so they are rejected too.
    Array.from(expenses as unknown[]).every(
      (e) => isRecord(e) && typeof e.enabled === 'boolean' && isSafeAmount(e.amountSatang),
    )
  )
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
