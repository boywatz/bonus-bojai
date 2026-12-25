import { selectGrossBonus, selectPriorAnnual } from '../bonus/index.js'
import { applyRateBps, effectiveRateBps, isSafeAmount, sumAmounts } from '../money/index.js'
import type { Income } from '../plan/types.js'
import { annualTaxSatang } from './progressive.js'
import { findTaxRule, type TaxRule } from './rules.js'
import type {
  Amount,
  AmountSource,
  AssumptionNote,
  EstimateIncome,
  MissingReason,
} from './index.js'

const known = (satang: number, source: AmountSource): Amount => ({ known: true, satang, source })
const unknown = (reason: MissingReason): Amount => ({ known: false, reason })

/** M: the entered net always wins; otherwise gross less a twelfth of the tax on B. */
function netSalary(income: Income, prior: Amount, rule: TaxRule | null): Amount {
  const net = income.netMonthlySatang
  if (net !== undefined) return isSafeAmount(net) ? known(net, 'entered') : unknown('overflow')
  const gross = income.grossMonthlySatang
  if (gross === undefined) return unknown('missing-salary')
  if (!rule) return unknown('unsupported-year')
  if (!prior.known) return prior
  const tax = annualTaxSatang(prior.satang, income.deductionsSatang ?? 0, rule)
  if (!isSafeAmount(gross) || tax === null) return unknown('overflow')
  // Rounded once on the final figure, so the division is not rounded on its own.
  const twelveMonths = BigInt(gross) * 12n - BigInt(tax)
  if (twelveMonths < 0n) return unknown('salary-estimate-invalid')
  return known(Number((twelveMonths * 2n + 12n) / 24n), 'estimated')
}

/** The chosen withholding on G. A choice that no longer fits is reported, never switched. */
function bonusTax(income: Income, gross: Amount, prior: Amount, rule: TaxRule | null): Amount {
  if (!gross.known) return gross
  const choice = income.taxChoice
  if (choice.kind === 'percent') {
    const satang = applyRateBps(gross.satang, choice.rateBps)
    if (satang === null) return unknown('overflow')
    // An unvalidated rate above 100% must not produce a negative net bonus.
    return satang > gross.satang ? unknown('deduction-exceeds-bonus') : known(satang, 'derived')
  }
  if (choice.kind === 'amount') {
    if (!isSafeAmount(choice.amountSatang)) return unknown('overflow')
    return choice.amountSatang > gross.satang
      ? unknown('deduction-exceeds-bonus')
      : known(choice.amountSatang, 'entered')
  }
  if (!rule) return unknown('unsupported-year')
  if (!prior.known) return prior
  const total = sumAmounts([prior.satang, gross.satang])
  if (total === null) return unknown('overflow')
  const deductions = income.deductionsSatang ?? 0
  const before = annualTaxSatang(prior.satang, deductions, rule)
  const after = annualTaxSatang(total, deductions, rule)
  return before === null || after === null
    ? unknown('overflow')
    : known(after - before, 'estimated')
}

const combined = (a: AmountSource, b: AmountSource): AmountSource =>
  a === 'estimated' || b === 'estimated' ? 'estimated' : 'derived'

export const estimateIncome: EstimateIncome = ({ income, payoutYearBE, taxRuleId }) => {
  const usesRule =
    income.taxChoice.kind === 'auto' ||
    (income.netMonthlySatang === undefined && income.grossMonthlySatang !== undefined)
  const rule = usesRule ? findTaxRule(payoutYearBE, taxRuleId) : null

  const priorAnnual = selectPriorAnnual(income)
  const grossBonus = selectGrossBonus(income)
  const salary = netSalary(income, priorAnnual, rule)
  const tax = bonusTax(income, grossBonus, priorAnnual, rule)
  const netBonus: Amount =
    grossBonus.known && tax.known
      ? known(grossBonus.satang - tax.satang, combined(grossBonus.source, tax.source))
      : tax

  let totalIncoming: Amount
  if (!salary.known) totalIncoming = salary
  else if (!netBonus.known) totalIncoming = netBonus
  else {
    const total = sumAmounts([salary.satang, netBonus.satang])
    totalIncoming =
      total === null ? unknown('overflow') : known(total, combined(salary.source, netBonus.source))
  }

  const salaryEstimated = salary.known && salary.source === 'estimated'
  const autoTaxed = income.taxChoice.kind === 'auto' && tax.known
  const notes: AssumptionNote[] = []
  const priorFromNet =
    priorAnnual.known && priorAnnual.source === 'from-net' && (autoTaxed || salaryEstimated)
  if (priorFromNet || (grossBonus.known && grossBonus.source === 'from-net'))
    notes.push('net-used-as-base')
  if ((autoTaxed || salaryEstimated) && income.deductionsSatang === undefined)
    notes.push('deductions-not-included')
  if (salaryEstimated) notes.push('salary-estimate-excludes-other-deductions')

  return {
    taxRuleId: rule?.id ?? null,
    netSalary: salary,
    grossBonus,
    priorAnnual,
    bonusTax: tax,
    netBonus,
    totalIncoming,
    effectiveRateBps:
      grossBonus.known && tax.known ? effectiveRateBps(tax.satang, grossBonus.satang) : null,
    notes,
  }
}
