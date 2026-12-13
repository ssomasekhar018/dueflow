import type { Request, Response } from 'express'
import { sendSuccess } from '../lib/response.js'
import { createBusiness, getMyBusiness, updateMyBusiness } from '../services/business.service.js'

export async function createBusinessHandler(req: Request, res: Response): Promise<void> {
  const business = await createBusiness(req.auth!, req.body)
  sendSuccess(res, 201, 'Business created successfully', business)
}

export async function getMyBusinessHandler(req: Request, res: Response): Promise<void> {
  const business = await getMyBusiness(req.auth!.userId)
  sendSuccess(res, 200, 'Business retrieved successfully', business)
}

export async function updateMyBusinessHandler(req: Request, res: Response): Promise<void> {
  const business = await updateMyBusiness(req.auth!, req.business!.id, req.body)
  sendSuccess(res, 200, 'Business updated successfully', business)
}
