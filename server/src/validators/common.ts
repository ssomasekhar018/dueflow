import { z } from 'zod'
import { parseMoney } from '../lib/money.js'

export const emailSchema = z
  .string()
  .trim()
  .email('Enter a valid email address')
  .max(254)
  .transform((value) => value.toLowerCase())

export const phoneSchema = z
  .string()
  .trim()
  .regex(/^\+?[0-9][0-9\s()-]{6,18}$/, 'Enter a valid phone number')

export const currencySchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z]{3}$/, 'Use a 3-letter currency code')
  .transform((value) => value.toUpperCase())

export const dateOnlySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .refine((value) => {
    const [year, month, day] = value.split('-').map(Number)
    if (year === undefined || month === undefined || day === undefined) {
      return false
    }
    const date = new Date(Date.UTC(year, month - 1, day))
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  }, 'Enter a real calendar date')

export const dateTimeSchema = z
  .string()
  .datetime({ offset: true })
  .transform((value) => new Date(value))

export const moneySchema = z.union([z.string(), z.number()]).transform((value, ctx) => {
  try {
    return parseMoney(value)
  } catch {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Amount must be a positive number with at most 2 decimal places',
    })
    return z.NEVER
  }
})

export const idParamSchema = z.object({
  id: z.string().uuid('Enter a valid id'),
})

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().min(1).max(100).optional(),
})

export function atLeastOneField(value: object, ctx: z.RefinementCtx): void {
  const hasValue = Object.values(value).some((item) => item !== undefined)
  if (!hasValue) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Provide at least one field to update',
    })
  }
}
