import { expect, test } from 'vitest'
import {
  applyRateBps,
  effectiveRateBps,
  formatHundredths,
  multiplyMonths,
  mulDivHalfUp,
  parseHundredths,
  sumAmounts,
} from '../../packages/core/src/index.js'

const max = Number.MAX_SAFE_INTEGER

test('rounds half-up to one satang', () => {
  expect(applyRateBps(1, 5000)).toBe(1) // T09
  expect(applyRateBps(1, 4999)).toBe(0)
  expect(multiplyMonths(3, 50)).toBe(2)
  expect(mulDivHalfUp(5_000_000, 1, 12)).toBe(416_667)
})

test('handles 0, 100% and values past safe integers', () => {
  expect(applyRateBps(0, 10_000)).toBe(0)
  expect(applyRateBps(max, 10_000)).toBe(max)
  expect(multiplyMonths(max, 101)).toBeNull()
  expect(sumAmounts([max, 1])).toBeNull()
  expect(sumAmounts([1, 2])).toBe(3)
  for (const bad of [-1, 0.5, NaN, Infinity, max + 1]) {
    expect(applyRateBps(bad, 1)).toBeNull()
    expect(sumAmounts([bad])).toBeNull()
  }
  expect(mulDivHalfUp(1, 1, 0)).toBeNull()
})

test('a zero bonus has no effective rate', () => {
  expect(effectiveRateBps(0, 0)).toBeNull()
  expect(effectiveRateBps(1_400_000, 10_000_000)).toBe(1400)
})

test('empty, zero and unfinished text stay distinct', () => {
  expect(parseHundredths('  ')).toEqual({ status: 'empty' })
  expect(parseHundredths('0')).toEqual({ status: 'ok', hundredths: 0 })
  expect(parseHundredths('0.01')).toEqual({ status: 'ok', hundredths: 1 })
  expect(parseHundredths('1.5')).toEqual({ status: 'ok', hundredths: 150 })
  for (const bad of ['5.', '.5', '1.234', '-1', '1e3', 'NaN', 'Infinity', '1,000', '9'.repeat(30)])
    expect(parseHundredths(bad)).toEqual({ status: 'invalid' })
})

test('converts back without loss', () => {
  for (const value of [0, 1, 10, 100, 12_345, max]) {
    const text = formatHundredths(value)
    expect(parseHundredths(text ?? '')).toEqual({ status: 'ok', hundredths: value })
  }
  expect(formatHundredths(-1)).toBeNull()
})
