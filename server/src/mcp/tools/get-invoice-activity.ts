import { prisma } from '../../config/prisma.js'
import { dateOnlyToString } from '../../lib/dates.js'
import { listActivities } from '../../services/activity.service.js'
import { getInvoice } from '../../services/invoice.service.js'
import { listPayments } from '../../services/payment.service.js'
import { listReminders } from '../../services/reminder.service.js'
import type { McpBusiness } from '../auth.js'
import type { InvoiceActivityInput } from '../schemas/activity.schema.js'
import { toolResult } from '../result.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'

export async function getInvoiceActivity(
  business: McpBusiness,
  input: InvoiceActivityInput,
): Promise<CallToolResult> {
  if (input.invoiceId) {
    await getInvoice(business.id, input.invoiceId)
  }

  const invoiceFilter = input.invoiceId ? { id: input.invoiceId } : {}
  const includePayments = !input.activityType || input.activityType === 'PAYMENT_RECORDED' || input.activityType === 'INVOICE_MARKED_PAID'
  const includeReminders = !input.activityType || input.activityType.startsWith('REMINDER_')
  const includeCommitments = !input.activityType

  const [activities, payments, reminders, promises, disputes] = await Promise.all([
    listActivities(business.id, {
      page: 1,
      limit: input.limit,
      invoiceId: input.invoiceId,
      activityType: input.activityType,
    }),
    includePayments
      ? listPayments(business.id, { page: 1, limit: input.limit, invoiceId: input.invoiceId })
      : Promise.resolve(null),
    includeReminders
      ? listReminders(business.id, { page: 1, limit: input.limit, invoiceId: input.invoiceId })
      : Promise.resolve(null),
    includeCommitments
      ? prisma.paymentPromise.findMany({
          where: { invoice: { businessId: business.id, ...invoiceFilter } },
          orderBy: { createdAt: 'desc' },
          take: input.limit,
          select: {
            id: true,
            invoiceId: true,
            promisedDate: true,
            customerNote: true,
            status: true,
            createdAt: true,
          },
        })
      : Promise.resolve(null),
    includeCommitments
      ? prisma.dispute.findMany({
          where: { invoice: { businessId: business.id, ...invoiceFilter } },
          orderBy: { createdAt: 'desc' },
          take: input.limit,
          select: {
            id: true,
            invoiceId: true,
            reason: true,
            description: true,
            status: true,
            createdAt: true,
          },
        })
      : Promise.resolve(null),
  ])

  return toolResult({
    success: true,
    message: 'Invoice activity retrieved successfully',
    data: {
      activities: activities.items.map((item) => ({
        id: item.id,
        invoiceId: item.invoiceId,
        activityType: item.activityType,
        description: item.description,
        metadata: item.metadata,
        createdAt: item.createdAt,
      })),
      payments: payments
        ? payments.items.map((item) => ({
            id: item.id,
            invoiceId: item.invoiceId,
            invoiceNumber: item.invoiceNumber,
            amount: item.amount,
            currency: item.currency,
            paymentMethod: item.paymentMethod,
            transactionReference: item.transactionReference,
            paymentDate: item.paymentDate,
            verificationStatus: item.verificationStatus,
            source: item.source,
            createdAt: item.createdAt,
          }))
        : undefined,
      reminders: reminders
        ? reminders.items.map((item) => ({
            id: item.id,
            invoiceId: item.invoiceId,
            invoiceNumber: item.invoiceNumber,
            stage: item.stage,
            status: item.status,
            subject: item.subject,
            scheduledAt: item.scheduledAt,
            approvedAt: item.approvedAt,
            sentAt: item.sentAt,
            deliveryStatus: item.deliveryStatus,
            retryCount: item.retryCount,
            lastAttemptAt: item.lastAttemptAt,
            failureReason: item.failureReason,
            providerMessageId: item.providerMessageId,
          }))
        : undefined,
      paymentPromises: promises
        ? promises.map((item) => ({
            id: item.id,
            invoiceId: item.invoiceId,
            promisedDate: dateOnlyToString(item.promisedDate),
            customerNote: item.customerNote,
            status: item.status,
            createdAt: item.createdAt.toISOString(),
          }))
        : undefined,
      disputes: disputes
        ? disputes.map((item) => ({
            id: item.id,
            invoiceId: item.invoiceId,
            reason: item.reason,
            description: item.description,
            status: item.status,
            createdAt: item.createdAt.toISOString(),
          }))
        : undefined,
    },
  })
}
