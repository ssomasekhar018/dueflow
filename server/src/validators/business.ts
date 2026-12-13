import { z } from 'zod'
import { atLeastOneField, currencySchema, emailSchema, phoneSchema } from './common.js'

function isValidTimeZone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz })
    return true
  } catch {
    return false
  }
}

const timezoneSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .refine(isValidTimeZone, 'Enter a valid IANA timezone (e.g. Asia/Kolkata)')

const businessFields = {
  businessName: z.string().trim().min(1).max(160),
  email: emailSchema,
  phone: phoneSchema.nullable().optional(),
  address: z.string().trim().min(1).max(500).nullable().optional(),
  logoUrl: z.string().trim().url('Enter a valid logo URL').max(2000).nullable().optional(),
  currency: currencySchema.optional(),
  timezone: timezoneSchema.optional(),
  fullName: z.string().trim().min(1).max(160).optional(),
}

export const createBusinessSchema = z.object({
  businessName: businessFields.businessName,
  email: businessFields.email,
  phone: businessFields.phone,
  address: businessFields.address,
  logoUrl: businessFields.logoUrl,
  currency: currencySchema.default('INR'),
  timezone: timezoneSchema.default('Asia/Kolkata'),
  fullName: businessFields.fullName,
})

export const updateBusinessSchema = z
  .object({
    businessName: businessFields.businessName.optional(),
    email: businessFields.email.optional(),
    phone: businessFields.phone,
    address: businessFields.address,
    logoUrl: businessFields.logoUrl,
    currency: businessFields.currency,
    timezone: businessFields.timezone,
    fullName: businessFields.fullName,
  })
  .superRefine(atLeastOneField)

export type CreateBusinessInput = z.infer<typeof createBusinessSchema>
export type UpdateBusinessInput = z.infer<typeof updateBusinessSchema>
