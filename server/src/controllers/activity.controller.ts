import type { Request, Response } from 'express'
import { sendSuccess } from '../lib/response.js'
import { listActivities } from '../services/activity.service.js'
import type { ListActivityQuery } from '../validators/activity.js'

export async function listActivitiesHandler(req: Request, res: Response): Promise<void> {
  const result = await listActivities(req.business!.id, req.queryData as ListActivityQuery)
  sendSuccess(res, 200, 'Activities retrieved successfully', result)
}
