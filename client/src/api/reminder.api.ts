import { apiRequest, buildQueryString } from './client'
import type { ListResult, Reminder, ReminderPreview, ReminderStatus } from '@/types/api'

export type ListReminderParams = {
  page?: number
  limit?: number
  invoiceId?: string
  status?: ReminderStatus
}

export type CreateReminderPayload = {
  invoiceId: string
  stage: number
  subject: string
  message: string
  scheduledAt: string
  status?: 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'SCHEDULED' | 'PAUSED' | 'CANCELLED'
}

export type UpdateReminderPayload = {
  stage?: number
  subject?: string
  message?: string
  scheduledAt?: string
  status?: 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'SCHEDULED' | 'PAUSED' | 'CANCELLED'
}

export function listReminders(params: ListReminderParams = {}): Promise<ListResult<Reminder>> {
  return apiRequest<ListResult<Reminder>>(`/api/reminders${buildQueryString(params)}`)
}

export function previewReminder(id: string): Promise<ReminderPreview> {
  return apiRequest<ReminderPreview>(`/api/reminders/${id}/preview`)
}

export function createReminder(payload: CreateReminderPayload): Promise<Reminder> {
  return apiRequest<Reminder>('/api/reminders', { method: 'POST', body: payload })
}

export function updateReminder(id: string, payload: UpdateReminderPayload): Promise<Reminder> {
  return apiRequest<Reminder>(`/api/reminders/${id}`, { method: 'PUT', body: payload })
}

export function approveReminder(id: string, scheduleImmediately = true): Promise<Reminder> {
  return apiRequest<Reminder>(`/api/reminders/${id}/approve`, {
    method: 'PATCH',
    body: { scheduleImmediately },
  })
}

export function pauseReminder(id: string): Promise<Reminder> {
  return apiRequest<Reminder>(`/api/reminders/${id}/pause`, { method: 'PATCH' })
}

export function resumeReminder(id: string): Promise<Reminder> {
  return apiRequest<Reminder>(`/api/reminders/${id}/resume`, { method: 'PATCH' })
}

export function cancelReminder(id: string): Promise<Reminder> {
  return apiRequest<Reminder>(`/api/reminders/${id}/cancel`, { method: 'PATCH' })
}
