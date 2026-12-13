import { z } from 'zod'
import { atLeastOneField, emailSchema, paginationSchema, phoneSchema } from './common.js'

const customerFields = {
  name: z.string().trim().min(1).max(160),
  email: emailSchema.nullable().optional(),
  phone: phoneSchema.nullable().optional(),
  companyName: z.string().trim().min(1).max(160).nullable().optional(),
}

export const createCustomerSchema = z.object({
  name: customerFields.name,
  email: customerFields.email,
  phone: customerFields.phone,
  companyName: customerFields.companyName,
})

export const updateCustomerSchema = z
  .object({
    name: customerFields.name.optional(),
    email: customerFields.email,
    phone: customerFields.phone,
    companyName: customerFields.companyName,
  })
  .superRefine(atLeastOneField)

export const listCustomerSchema = paginationSchema

export type CreateCustomerInput = z.infer<typeof createCustomerSchema>
export type UpdateCustomerInput = z.infer<typeof updateCustomerSchema>
export type ListCustomerQuery = z.infer<typeof listCustomerSchema>
