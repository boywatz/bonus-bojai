import { BPS_SCALE, applyRateBps, isSafeAmount } from '../money/index.js'
import type { TaxRule } from './rules.js'

/** P(T): each rate applies to its own slice; the total is rounded once. */
export function progressiveTaxSatang(taxableSatang: number, rule: TaxRule): number | null {
  if (!isSafeAmount(taxableSatang)) return null
  let lower = 0
  let scaled = 0n
  for (const bracket of rule.brackets) {
    const upper = Math.min(taxableSatang, bracket.upToSatang ?? taxableSatang)
    if (upper <= lower) break
    scaled += BigInt(upper - lower) * BigInt(bracket.rateBps)
    lower = upper
  }
  // Rates are below 100%, so the result never exceeds the safe input.
  const scale = BigInt(BPS_SCALE)
  return Number((scaled * 2n + scale) / (scale * 2n))
}

/** T(X) = max(0, X − E(X) − D). */
export function taxableSatang(
  incomeSatang: number,
  deductionsSatang: number,
  rule: TaxRule,
): number | null {
  const share = applyRateBps(incomeSatang, rule.expenseRateBps)
  if (share === null || !isSafeAmount(deductionsSatang)) return null
  const expense = Math.min(share, rule.expenseCapSatang)
  return Math.max(0, incomeSatang - expense - deductionsSatang)
}

/** P(T(X)) for a yearly income before the standard expense and deductions. */
export function annualTaxSatang(
  incomeSatang: number,
  deductionsSatang: number,
  rule: TaxRule,
): number | null {
  const taxable = taxableSatang(incomeSatang, deductionsSatang, rule)
  return taxable === null ? null : progressiveTaxSatang(taxable, rule)
}
