import { Resend } from 'resend'
import { z } from 'zod'
import { env } from '../config/env.js'
import { AppError } from '../lib/errors.js'

export type SendEmailInput = {
  to: string
  subject: string
  html: string
  text: string
  replyTo?: string
  idempotencyKey?: string
}

export type SendEmailResult = {
  providerMessageId: string
}

export interface EmailProvider {
  send(input: SendEmailInput): Promise<SendEmailResult>
}

const emailValidator = z.string().trim().email()

function isPlaceholder(value: string | undefined): boolean {
  if (!value || value.trim() === '') return true
  return value.includes('re_your_api_key') || value.includes('yourdomain.com')
}

export function isEmailConfigured(): boolean {
  return !isPlaceholder(env.resendApiKey) && !isPlaceholder(env.resendFromEmail)
}

let resendClient: Resend | undefined

function getResendClient(): { client: Resend; from: string } {
  if (!isEmailConfigured() || !env.resendApiKey || !env.resendFromEmail) {
    throw new AppError(
      503,
      'Email provider (Resend) is not configured. Set RESEND_API_KEY and RESEND_FROM_EMAIL.',
      'EMAIL_NOT_CONFIGURED',
    )
  }

  if (!resendClient) {
    resendClient = new Resend(env.resendApiKey)
  }

  return { client: resendClient, from: env.resendFromEmail }
}

export const resendEmailProvider: EmailProvider = {
  async send(input: SendEmailInput): Promise<SendEmailResult> {
    const parsedEmail = emailValidator.safeParse(input.to)
    if (!parsedEmail.success) {
      throw new AppError(400, 'Customer email address is invalid.', 'INVALID_RECIPIENT_EMAIL')
    }

    const { client, from } = getResendClient()
    const { data, error } = await client.emails.send(
      {
        from,
        to: parsedEmail.data,
        subject: input.subject,
        html: input.html,
        text: input.text,
        replyTo: input.replyTo,
      },
      input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : undefined,
    )

    if (error || !data?.id) {
      throw new AppError(
        502,
        error?.message ?? 'Email provider rejected the delivery request.',
        'EMAIL_DELIVERY_FAILED',
      )
    }

    return { providerMessageId: data.id }
  },
}
