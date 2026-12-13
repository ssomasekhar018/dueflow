import type { Activity, Prisma } from '@prisma/client'
import { prisma } from '../config/prisma.js'
import { pageSkip, toPagination } from '../lib/pagination.js'
import type { ListResult } from '../types/api.js'
import type { ListActivityQuery } from '../validators/activity.js'

export type ActivityResponse = {
  id: string
  businessId: string
  invoiceId: string | null
  activityType: string
  description: string
  metadata: Prisma.JsonValue
  createdAt: string
}

function serializeActivity(activity: Activity): ActivityResponse {
  return {
    id: activity.id,
    businessId: activity.businessId,
    invoiceId: activity.invoiceId,
    activityType: activity.activityType,
    description: activity.description,
    metadata: activity.metadata,
    createdAt: activity.createdAt.toISOString(),
  }
}

export async function listActivities(
  businessId: string,
  query: ListActivityQuery,
): Promise<ListResult<ActivityResponse>> {
  const where: Prisma.ActivityWhereInput = {
    businessId,
    ...(query.invoiceId ? { invoiceId: query.invoiceId } : {}),
    ...(query.activityType ? { activityType: query.activityType } : {}),
  }

  const [total, activities] = await Promise.all([
    prisma.activity.count({ where }),
    prisma.activity.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: pageSkip(query.page, query.limit),
      take: query.limit,
    }),
  ])

  return {
    items: activities.map(serializeActivity),
    pagination: toPagination(query.page, query.limit, total),
  }
}
