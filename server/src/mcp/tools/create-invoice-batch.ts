import { Prisma } from '@prisma/client'
import { prisma } from '../../config/prisma.js'
import { AppError, isAppError } from '../../lib/errors.js'
import { decimalToString } from '../../lib/money.js'
import { dateOnlyToUtc } from '../../lib/dates.js'
import { createCustomer } from '../../services/customer.service.js'
import { createInvoice } from '../../services/invoice.service.js'
import { createReminder } from '../../services/reminder.service.js'
import type { McpBusiness } from '../auth.js'
import type { CreateInvoiceBatchInput } from '../schemas/invoice.schema.js'
import { toolResult, type ToolPayload } from '../result.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'

type CreatedInvoice = {
  id: string
  invoiceNumber: string
  customerId: string
  customerName: string
  amount: string
  currency: string
  status: string
  issueDate: string
  dueDate: string
  reminderCreated: boolean
}

type BatchError = {
  invoiceNumber: string
  code: string
  message: string
}

async function resolveCustomer(
  businessId: string,
  name: string,
  email: string,
  companyName?: string,
): Promise<{ id: string; name: string }> {
  const existing = await prisma.customer.findFirst({
    where: { businessId, email },
    select: { id: true, name: true },
  })
  if (existing) {
    return existing
  }

  try {
    const created = await createCustomer(businessId, { name, email, companyName })
    return { id: created.id, name: created.name }
  } catch (error) {
    if (isAppError(error) && error.code === 'CUSTOMER_EMAIL_EXISTS') {
      const raced = await prisma.customer.findFirst({
        where: { businessId, email },
        select: { id: true, name: true },
      })
      if (raced) {
        return raced
      }
    }
    throw error
  }
}

function draftScheduledAt(dueDate: string): Date {
  const date = dateOnlyToUtc(dueDate)
  date.setUTCHours(9, 0, 0, 0)
  return date
}

export async function createInvoiceBatch(
  business: McpBusiness,
  input: CreateInvoiceBatchInput,
): Promise<CallToolResult> {
  const created: CreatedInvoice[] = []
  const errors: BatchError[] = []

  for (const invoice of input.invoices) {
    try {
      const clash = await prisma.invoice.findFirst({
        where: { businessId: business.id, invoiceNumber: invoice.invoiceNumber },
        select: { id: true },
      })
      if (clash) {
        throw new AppError(409, 'Invoice number already exists.', 'INVOICE_NUMBER_TAKEN')
      }

      const customer = await resolveCustomer(
        business.id,
        invoice.customerName,
        invoice.customerEmail,
        invoice.companyName,
      )
      const saved = await createInvoice(business, {
        customerId: customer.id,
        invoiceNumber: invoice.invoiceNumber,
        description: invoice.description,
        amount: invoice.amount,
        currency: invoice.currency ?? business.currency,
        issueDate: invoice.issueDate,
        dueDate: invoice.dueDate,
        paymentUrl: invoice.paymentUrl,
      })

      let reminderCreated = false
      if (input.createReminderSequences) {
        const amount = decimalToString(new Prisma.Decimal(saved.amount))
        await createReminder(business.id, {
          invoiceId: saved.id,
          stage: 1,
          subject: `Reminder for ${saved.invoiceNumber}`,
          message: `This is a reminder that invoice ${saved.invoiceNumber} for ${saved.currency} ${amount} is due on ${saved.dueDate}.`,
          scheduledAt: draftScheduledAt(saved.dueDate),
          status: 'DRAFT',
        })
        reminderCreated = true
      }

      created.push({
        id: saved.id,
        invoiceNumber: saved.invoiceNumber,
        customerId: customer.id,
        customerName: customer.name,
        amount: saved.amount,
        currency: saved.currency,
        status: saved.status,
        issueDate: saved.issueDate,
        dueDate: saved.dueDate,
        reminderCreated,
      })
    } catch (error) {
      const appError = isAppError(error)
        ? error
        : new AppError(500, 'The invoice could not be created.', 'INTERNAL_ERROR')
      if (!isAppError(error)) {
        console.error('MCP invoice batch item failed', error instanceof Error ? error.name : 'UnknownError')
      }
      errors.push({
        invoiceNumber: invoice.invoiceNumber,
        code: appError.code,
        message: appError.message,
      })
    }
  }

  const payload: ToolPayload = {
    success: errors.length === 0,
    message:
      errors.length === 0
        ? 'Invoices created successfully'
        : 'Some invoices could not be created',
    data: {
      createdCount: created.length,
      failedCount: errors.length,
      invoices: created,
      errors,
    },
  }

  return toolResult(payload, created.length === 0 && errors.length > 0)
}
