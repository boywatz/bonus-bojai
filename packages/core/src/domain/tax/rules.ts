// Versioned tax rules. A rule never changes once a plan may have saved its id:
// a correction is a new entry with a new id. Source links are in docs/work/W03.md.
export type TaxBracket = {
  /** Upper edge of the taxable base in satang. Null has no limit. */
  upToSatang: number | null
  rateBps: number
}
export type TaxRule = {
  id: string
  /** Payout years (BE) this rule may be applied to. No other year is inferred. */
  effectiveYearsBE: readonly number[]
  source: string
  /** False until the release review confirms the law in force for every listed year. */
  releaseVerified: boolean
  expenseRateBps: number
  expenseCapSatang: number
  brackets: readonly TaxBracket[]
}

const baht = (value: number) => value * 100

export const TAX_RULES: readonly TaxRule[] = [
  {
    id: 'th-pit-401-2570-rc1',
    effectiveYearsBE: [2570],
    source:
      'Revenue Department: Revenue Code sections 40 and 42 bis, personal income tax rate schedule ' +
      '(from tax year 2560), Royal Decree 470. Checked 23 Dec 2569; year 2570 not confirmed.',
    releaseVerified: false,
    expenseRateBps: 5_000,
    expenseCapSatang: baht(100_000),
    brackets: [
      { upToSatang: baht(150_000), rateBps: 0 },
      { upToSatang: baht(300_000), rateBps: 500 },
      { upToSatang: baht(500_000), rateBps: 1_000 },
      { upToSatang: baht(750_000), rateBps: 1_500 },
      { upToSatang: baht(1_000_000), rateBps: 2_000 },
      { upToSatang: baht(2_000_000), rateBps: 2_500 },
      { upToSatang: baht(5_000_000), rateBps: 3_000 },
      { upToSatang: null, rateBps: 3_500 },
    ],
  },
]

/**
 * A saved id is honoured as is. An unknown id, or one that does not cover the year,
 * gives null rather than another rule. Without a saved id the year picks the rule.
 */
export function findTaxRule(payoutYearBE: number, taxRuleId: string | null): TaxRule | null {
  const rule = TAX_RULES.find(
    (candidate) =>
      candidate.effectiveYearsBE.includes(payoutYearBE) &&
      (taxRuleId === null || candidate.id === taxRuleId),
  )
  return rule ?? null
}
