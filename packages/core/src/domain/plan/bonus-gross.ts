import { multiplyMonths } from '../money/index.js'
import type { Bonus, Income } from './types.js'

/**
 * Gross bonus in satang. A months bonus multiplies the company basis, then gross
 * salary, then net salary. Null means there is not enough data or the result overflows.
 */
export function bonusGrossSatang(income: Omit<Income, 'bonus'> & { bonus: Bonus }): number | null {
  const bonus = income.bonus
  if (bonus.kind === 'fixed') return bonus.amountSatang
  const basis = bonus.basisSatang ?? income.grossMonthlySatang ?? income.netMonthlySatang
  return basis === undefined ? null : multiplyMonths(basis, bonus.hundredths)
}
