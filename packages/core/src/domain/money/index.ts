// Money is a non-negative safe integer number of satang. Multiplication runs in BigInt.
export const BPS_SCALE = 10_000
const max = BigInt(Number.MAX_SAFE_INTEGER)

export function isSafeAmount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

/** Half-up value of amount × numerator ÷ denominator, or null when an input or result is unusable. */
export function mulDivHalfUp(
  amount: number,
  numerator: number,
  denominator: number,
): number | null {
  if (!isSafeAmount(amount) || !isSafeAmount(numerator) || !isSafeAmount(denominator)) return null
  if (denominator === 0) return null
  const d = BigInt(denominator)
  const result = (BigInt(amount) * BigInt(numerator) * 2n + d) / (d * 2n)
  return result > max ? null : Number(result)
}

export const applyRateBps = (amountSatang: number, rateBps: number) =>
  mulDivHalfUp(amountSatang, rateBps, BPS_SCALE)

export const multiplyMonths = (basisSatang: number, monthsHundredths: number) =>
  mulDivHalfUp(basisSatang, monthsHundredths, 100)

/** Tax over gross for display. Null stands for "—" when there is no bonus. */
export const effectiveRateBps = (taxSatang: number, grossSatang: number) =>
  mulDivHalfUp(taxSatang, BPS_SCALE, grossSatang)

export function sumAmounts(values: readonly number[]): number | null {
  let total = 0n
  for (const value of values) {
    if (!isSafeAmount(value)) return null
    total += BigInt(value)
  }
  return total > max ? null : Number(total)
}

/** What a text field holds. Empty is different from zero, and typing errors stay out of data. */
export type DecimalInput =
  { status: 'empty' } | { status: 'ok'; hundredths: number } | { status: 'invalid' }

/** Parses baht, months or percent with up to two decimals into hundredths. */
export function parseHundredths(text: string): DecimalInput {
  const value = text.trim()
  if (value === '') return { status: 'empty' }
  const match = value.length <= 20 ? /^(\d+)(?:\.(\d{1,2}))?$/.exec(value) : null
  if (!match) return { status: 'invalid' }
  const hundredths = BigInt(match[1] ?? '') * 100n + BigInt((match[2] ?? '').padEnd(2, '0'))
  if (hundredths > max) return { status: 'invalid' }
  return { status: 'ok', hundredths: Number(hundredths) }
}

export function formatHundredths(value: number): string | null {
  if (!isSafeAmount(value)) return null
  const digits = String(value).padStart(3, '0')
  return digits.slice(0, -2) + '.' + digits.slice(-2)
}
