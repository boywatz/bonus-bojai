// Bonus and income-base selection. The gross bonus rule itself lives with the plan.
import { isSafeAmount, mulDivHalfUp } from '../money/index.js'
import { bonusGrossSatang } from '../plan/bonus-gross.js'
import type { Income } from '../plan/types.js'
import type { Amount } from '../tax/index.js'

export { bonusGrossSatang }

/** G with where it came from: typed in baht, or months of a basis. */
export function selectGrossBonus(income: Income): Amount {
  const bonus = income.bonus
  if (
    bonus.kind === 'months' &&
    bonus.basisSatang === undefined &&
    income.grossMonthlySatang === undefined &&
    income.netMonthlySatang === undefined
  )
    return { known: false, reason: 'missing-bonus-basis' }
  const satang = bonusGrossSatang(income)
  if (!isSafeAmount(satang)) return { known: false, reason: 'overflow' }
  const source =
    bonus.kind === 'fixed'
      ? 'entered'
      : bonus.basisSatang !== undefined
        ? 'derived'
        : income.grossMonthlySatang !== undefined
          ? 'from-gross'
          : 'from-net'
  return { known: true, satang, source }
}

/** B: the yearly amount typed in, else 12 × gross, else 12 × net as a stand-in. */
export function selectPriorAnnual(income: Income): Amount {
  const entered = income.annualBeforeBonusSatang
  if (entered !== undefined)
    return isSafeAmount(entered)
      ? { known: true, satang: entered, source: 'entered' }
      : { known: false, reason: 'overflow' }
  const gross = income.grossMonthlySatang
  const monthly = gross ?? income.netMonthlySatang
  if (monthly === undefined) return { known: false, reason: 'missing-income-base' }
  const satang = mulDivHalfUp(monthly, 12, 1)
  return satang === null
    ? { known: false, reason: 'overflow' }
    : { known: true, satang, source: gross === undefined ? 'from-net' : 'from-gross' }
}
