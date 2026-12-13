import type { Customer, Prisma } from '@prisma/client'
import { prisma } from '../config/prisma.js'
import { AppError } from '../lib/errors.js'
import { pageSkip, toPagination } from '../lib/pagination.js'
import { isForeignKeyViolation, isUniqueViolation } from '../lib/prisma-errors.js'
import type { ListResult } from '../types/api.js'
import type { CreateCustomerInput, ListCustomerQuery, UpdateCustomerInput } from '../validators/customer.js'
import { recordActivity } from './activity-log.service.js'

export type CustomerResponse = {
  id: string
  businessId: string
  name: string
  email: string | null
  phone: string | null
  companyName: string | null
  createdAt: string
  updatedAt: string
}

function serializeCustomer(customer: Customer): CustomerResponse {
  return {
    id: customer.id,
    businessId: customer.businessId,
    name: customer.name,
    email: customer.email,
    phone: customer.phone,
    companyName: customer.companyName,
    createdAt: customer.createdAt.toISOString(),
    updatedAt: customer.updatedAt.toISOString(),
  }
}

function searchFilter(search: string | undefined): Prisma.CustomerWhereInput {
  if (!search) {
    return {}
  }

  return {
    OR: [
      { name: { contains: search, mode: 'insensitive' } },
      { email: { contains: search, mode: 'insensitive' } },
      { companyName: { contains: search, mode: 'insensitive' } },
      { phone: { contains: search, mode: 'insensitive' } },
    ],
  }
}

async function assertEmailAvailable(
  tx: Prisma.TransactionClient,
  businessId: string,
  email: string | null | undefined,
  customerId?: string,
): Promise<void> {
  if (!email) {
    return
  }

  const duplicate = await tx.customer.findFirst({
    where: {
      businessId,
      email,
      ...(customerId ? { NOT: { id: customerId } } : {}),
    },
  })

  if (duplicate) {
    throw new AppError(409, 'A customer with this email already exists.', 'CUSTOMER_EMAIL_EXISTS')
  }
}

export async function createCustomer(
  businessId: string,
  input: CreateCustomerInput,
): Promise<CustomerResponse> {
  try {
    const customer = await prisma.$transaction(async (tx) => {
      await assertEmailAvailable(tx, businessId, input.email)
      const created = await tx.customer.create({
        data: {
          businessId,
          name: input.name,
          email: input.email ?? null,
          phone: input.phone ?? null,
          companyName: input.companyName ?? null,
        },
      })
      await recordActivity(tx, {
        businessId,
        activityType: 'CUSTOMER_CREATED',
        description: `Customer ${created.name} created.`,
        metadata: { customerId: created.id, email: created.email },
      })
      return created
    })

    return serializeCustomer(customer)
  } catch (error) {
    if (isUniqueViolation(error, 'email')) {
      throw new AppError(409, 'A customer with this email already exists.', 'CUSTOMER_EMAIL_EXISTS')
    }
    throw error
  }
}

export async function listCustomers(
  businessId: string,
  query: ListCustomerQuery,
): Promise<ListResult<CustomerResponse>> {
  const where: Prisma.CustomerWhereInput = {
    businessId,
    ...searchFilter(query.search),
  }

  const [total, customers] = await Promise.all([
    prisma.customer.count({ where }),
    prisma.customer.findMany({
      where,
      orderBy: { name: 'asc' },
      skip: pageSkip(query.page, query.limit),
      take: query.limit,
    }),
  ])

  return {
    items: customers.map(serializeCustomer),
    pagination: toPagination(query.page, query.limit, total),
  }
}

export async function getCustomer(businessId: string, id: string): Promise<CustomerResponse> {
  const customer = await prisma.customer.findFirst({ where: { id, businessId } })
  if (!customer) {
    throw new AppError(404, 'Customer not found.', 'CUSTOMER_NOT_FOUND')
  }
  return serializeCustomer(customer)
}

export async function updateCustomer(
  businessId: string,
  id: string,
  input: UpdateCustomerInput,
): Promise<CustomerResponse> {
  try {
    const customer = await prisma.$transaction(async (tx) => {
      const existing = await tx.customer.findFirst({ where: { id, businessId } })
      if (!existing) {
        throw new AppError(404, 'Customer not found.', 'CUSTOMER_NOT_FOUND')
      }
      await assertEmailAvailable(tx, businessId, input.email, existing.id)
      return tx.customer.update({
        where: { id: existing.id },
        data: {
          name: input.name,
          email: input.email,
          phone: input.phone,
          companyName: input.companyName,
        },
      })
    })

    return serializeCustomer(customer)
  } catch (error) {
    if (isUniqueViolation(error, 'email')) {
      throw new AppError(409, 'A customer with this email already exists.', 'CUSTOMER_EMAIL_EXISTS')
    }
    throw error
  }
}

export async function deleteCustomer(businessId: string, id: string): Promise<{ id: string }> {
  const existing = await prisma.customer.findFirst({ where: { id, businessId } })
  if (!existing) {
    throw new AppError(404, 'Customer not found.', 'CUSTOMER_NOT_FOUND')
  }

  try {
    await prisma.customer.delete({ where: { id: existing.id } })
  } catch (error) {
    if (isForeignKeyViolation(error)) {
      throw new AppError(
        409,
        'This customer has invoices and cannot be deleted.',
        'CUSTOMER_HAS_INVOICES',
      )
    }
    throw error
  }

  return { id: existing.id }
}
