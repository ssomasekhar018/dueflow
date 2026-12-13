import type { Prisma } from '@prisma/client'
import type { ActivityType } from '../constants/activity.js'

export async function recordActivity(
  tx: Prisma.TransactionClient,
  input: {
    businessId: string
    invoiceId?: string
    activityType: ActivityType
    description: string
    metadata?: Prisma.InputJsonValue
  },
): Promise<void> {
  await tx.activity.create({
    data: {
      businessId: input.businessId,
      invoiceId: input.invoiceId ?? null,
      activityType: input.activityType,
      description: input.description,
      metadata: input.metadata,
    },
  })
}
