import type { Business } from '@prisma/client'
import { prisma } from '../config/prisma.js'
import { AppError } from '../lib/errors.js'
import { isUniqueViolation } from '../lib/prisma-errors.js'
import type { AuthContext } from '../types/auth.js'
import type { CreateBusinessInput, UpdateBusinessInput } from '../validators/business.js'

export type BusinessResponse = {
  id: string
  ownerId: string
  businessName: string
  email: string
  phone: string | null
  address: string | null
  logoUrl: string | null
  currency: string
  timezone: string
  createdAt: string
  updatedAt: string
}

function serializeBusiness(business: Business): BusinessResponse {
  return {
    id: business.id,
    ownerId: business.ownerId,
    businessName: business.businessName,
    email: business.email,
    phone: business.phone,
    address: business.address,
    logoUrl: business.logoUrl,
    currency: business.currency,
    timezone: business.timezone,
    createdAt: business.createdAt.toISOString(),
    updatedAt: business.updatedAt.toISOString(),
  }
}

export function findBusinessByOwner(ownerId: string): Promise<Business | null> {
  return prisma.business.findUnique({ where: { ownerId } })
}

export function findBusinessById(id: string): Promise<Business | null> {
  return prisma.business.findUnique({ where: { id } })
}

export async function createBusiness(
  auth: AuthContext,
  input: CreateBusinessInput,
): Promise<BusinessResponse> {
  const existing = await findBusinessByOwner(auth.userId)
  if (existing) {
    throw new AppError(409, 'A business already exists for this account.', 'BUSINESS_EXISTS')
  }

  try {
    const business = await prisma.$transaction(async (tx) => {
      await tx.user.upsert({
        where: { id: auth.userId },
        create: {
          id: auth.userId,
          email: auth.email,
          fullName: input.fullName ?? auth.fullName,
        },
        update: {
          email: auth.email,
          fullName: input.fullName ?? auth.fullName,
        },
      })

      return tx.business.create({
        data: {
          ownerId: auth.userId,
          businessName: input.businessName,
          email: input.email,
          phone: input.phone ?? null,
          address: input.address ?? null,
          logoUrl: input.logoUrl ?? null,
          currency: input.currency,
          timezone: input.timezone,
        },
      })
    })

    return serializeBusiness(business)
  } catch (error) {
    if (isUniqueViolation(error, 'ownerId')) {
      throw new AppError(409, 'A business already exists for this account.', 'BUSINESS_EXISTS')
    }
    if (isUniqueViolation(error, 'email')) {
      throw new AppError(409, 'This email is already in use.', 'EMAIL_IN_USE')
    }
    throw error
  }
}

export async function getMyBusiness(ownerId: string): Promise<BusinessResponse> {
  const business = await findBusinessByOwner(ownerId)
  if (!business) {
    throw new AppError(404, 'Business not found.', 'BUSINESS_NOT_FOUND')
  }
  return serializeBusiness(business)
}

export async function updateMyBusiness(
  auth: AuthContext,
  businessId: string,
  input: UpdateBusinessInput,
): Promise<BusinessResponse> {
  const business = await prisma.$transaction(async (tx) => {
    const owned = await tx.business.findFirst({
      where: { id: businessId, ownerId: auth.userId },
    })
    if (!owned) {
      throw new AppError(404, 'Business not found.', 'BUSINESS_NOT_FOUND')
    }

    if (input.fullName) {
      await tx.user.update({
        where: { id: auth.userId },
        data: { fullName: input.fullName },
      })
    }

    return tx.business.update({
      where: { id: owned.id },
      data: {
        businessName: input.businessName,
        email: input.email,
        phone: input.phone,
        address: input.address,
        logoUrl: input.logoUrl,
        currency: input.currency,
        timezone: input.timezone,
      },
    })
  })

  return serializeBusiness(business)
}
