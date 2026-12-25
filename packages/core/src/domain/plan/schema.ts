// The single definition of stored shapes. TypeScript types are inferred from these schemas.
import { z } from 'zod'
import { BPS_SCALE } from '../money/index.js'

// The app's CSP forbids code generation, so Zod must not compile validators at run time.
z.config({ jitless: true })

export const SCHEMA_VERSION = 1
export const MAX_PLANS = 5
export const NAME_MAX_CODE_POINTS = 100

export const ICON_IDS = ['home', 'pig', 'plane', 'game', 'cat', 'gift'] as const
export const DEFAULT_ICON_ID = 'pig'
export const CATEGORIES = [
  'home',
  'travel',
  'fun',
  'tax',
  'savings',
  'investment',
  'other',
] as const
export const PRIORITIES = ['must', 'should', 'nice'] as const

/** Carried in custom Zod issues so the validator can report our own codes. */
const issue = (name: 'range' | 'format' | 'too-large' | 'duplicate') => ({
  code: 'custom' as const,
  params: { issue: name },
})

const amount = z.number().int().min(0)
const revision = z.number().int().min(1)
const id = z
  .string()
  .regex(/^[A-Za-z0-9-]{1,64}$/)
  .refine((value) => value !== 'new')
const timestamp = z.iso.datetime({ precision: 3 })

function name(minimum: number, keepSpaces: boolean) {
  return z.string().transform((value, context) => {
    const reject = (reason: 'range' | 'format' | 'too-large') => {
      context.addIssue(issue(reason))
      return z.NEVER
    }
    // Reject oversized input before walking its code points.
    if (value.length > NAME_MAX_CODE_POINTS * 4) return reject('too-large')
    if (/\p{Cc}/u.test(value)) return reject('format')
    const trimmed = value.trim()
    const length = Array.from(trimmed).length
    if (length < minimum || length > NAME_MAX_CODE_POINTS) return reject('range')
    // A draft restores exactly what was typed.
    return keepSpaces ? value : trimmed
  })
}

const bonus = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('fixed'), amountSatang: amount }),
  z.strictObject({
    kind: z.literal('months'),
    hundredths: amount,
    basisSatang: z.exactOptional(amount),
  }),
])

const taxChoice = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('auto') }),
  z.strictObject({ kind: z.literal('percent'), rateBps: z.number().int().min(0).max(BPS_SCALE) }),
  z.strictObject({ kind: z.literal('amount'), amountSatang: amount }),
])

/** An absent optional field means "not known", which is never the same as zero. */
const incomeShape = {
  netMonthlySatang: z.exactOptional(amount),
  grossMonthlySatang: z.exactOptional(amount),
  annualBeforeBonusSatang: z.exactOptional(amount),
  deductionsSatang: z.exactOptional(amount),
  taxChoice,
}
export const incomeSchema = z.strictObject({ ...incomeShape, bonus })
export const draftIncomeSchema = z.strictObject({ ...incomeShape, bonus: z.exactOptional(bonus) })

const expenseShape = {
  id,
  enabled: z.boolean(),
  iconId: z.exactOptional(z.enum(ICON_IDS)),
  category: z.exactOptional(z.enum(CATEGORIES)),
  priority: z.exactOptional(z.enum(PRIORITIES)),
  sliderMaxSatang: z.exactOptional(amount),
}
export const expenseSchema = z.strictObject({
  ...expenseShape,
  name: name(1, false),
  amountSatang: amount,
})
export const draftExpenseSchema = z.strictObject({
  ...expenseShape,
  name: name(0, true),
  amountSatang: z.exactOptional(amount),
})

function uniqueIds<T extends z.ZodType<{ id: string }>>(row: T) {
  return z.array(row).superRefine((rows, context) => {
    const seen = new Set<string>()
    rows.forEach((item, index) => {
      const key = (item as { id: string }).id
      if (seen.has(key)) context.addIssue({ ...issue('duplicate'), path: [index, 'id'] })
      seen.add(key)
    })
  })
}

const planFields = {
  id,
  payoutYearBE: z.number().int().min(2500).max(2699),
  taxRuleId: id.nullable(),
  includeSalary: z.boolean(),
}
const month = z.number().int().min(1).max(12)

export const planContentSchema = z.strictObject({
  ...planFields,
  name: name(1, false),
  payoutMonth: month,
  income: incomeSchema,
  expenses: uniqueIds(expenseSchema),
})

/** A plan in progress: required fields may still be missing and names may be empty. */
export const draftPlanSchema = z.strictObject({
  ...planFields,
  name: name(0, true),
  payoutMonth: z.exactOptional(month),
  income: draftIncomeSchema,
  expenses: uniqueIds(draftExpenseSchema),
})

export const planSchema = z.strictObject({
  ...planContentSchema.shape,
  schemaVersion: z.literal(SCHEMA_VERSION),
  revision,
  updatedAt: timestamp,
})

export const draftSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  draftId: id,
  draftRevision: revision,
  /** 'new' holds the single draft of a plan or copy that has never been saved. */
  slot: z.union([z.literal('new'), id]),
  baseRevision: revision.nullable(),
  updatedAt: timestamp,
  payload: draftPlanSchema,
})
