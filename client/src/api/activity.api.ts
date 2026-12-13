import { apiRequest, buildQueryString } from './client'
import type { Activity, ListResult } from '@/types/api'

export type ListActivityParams = {
  page?: number
  limit?: number
  invoiceId?: string
  activityType?: string
}

export function listActivities(params: ListActivityParams = {}): Promise<ListResult<Activity>> {
  return apiRequest<ListResult<Activity>>(`/api/activities${buildQueryString(params)}`)
}
