import { env } from '../config/env.js'

export type ReminderTemplateContext = {
  stage: number
  businessName: string
  businessEmail: string
  businessPhone?: string | null
  businessTimezone?: string
  customerName: string
  invoiceNumber: string
  amount: string
  outstandingBalance: string
  currency: string
  dueDate: string
  customSubject?: string
  customMessage?: string
  publicToken?: string | null
  paymentUrl?: string | null
}

export type RenderedReminderEmail = {
  stageTitle: string
  subject: string
  html: string
  text: string
}

const STAGE_PRESETS: Record<number, { title: string; defaultSubject: string; defaultLead: string }> = {
  1: {
    title: 'Friendly reminder (Upcoming due date)',
    defaultSubject: 'Friendly reminder: Invoice {{invoiceNumber}} is due on {{dueDate}}',
    defaultLead:
      'This is a friendly reminder that your invoice {{invoiceNumber}} for {{currency}} {{outstandingBalance}} is due on {{dueDate}}.',
  },
  2: {
    title: 'Polite payment reminder (1 day overdue)',
    defaultSubject: 'Payment reminder: Invoice {{invoiceNumber}} was due on {{dueDate}}',
    defaultLead:
      'We noticed that invoice {{invoiceNumber}} for {{currency}} {{outstandingBalance}} was due on {{dueDate}}. If you have already arranged payment, please disregard this note.',
  },
  3: {
    title: 'Professional follow-up (7 days overdue)',
    defaultSubject: 'Follow-up: Invoice {{invoiceNumber}} is 7 days past due',
    defaultLead:
      'Following up on invoice {{invoiceNumber}}, which has an outstanding balance of {{currency}} {{outstandingBalance}} and was due on {{dueDate}}.',
  },
  4: {
    title: 'Firm reminder (14 days overdue)',
    defaultSubject: 'Second notice: Invoice {{invoiceNumber}} is 14 days overdue',
    defaultLead:
      'This is a follow-up regarding overdue invoice {{invoiceNumber}} ({{currency}} {{outstandingBalance}} remaining, due {{dueDate}}). Please let us know when we can expect payment.',
  },
  5: {
    title: 'Final reminder (30 days overdue)',
    defaultSubject: 'Final reminder: Invoice {{invoiceNumber}} is 30 days overdue',
    defaultLead:
      'This is a final reminder for invoice {{invoiceNumber}} with an outstanding balance of {{currency}} {{outstandingBalance}} (due {{dueDate}}). Please settle this balance or contact us immediately.',
  },
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function safeHttpUrl(url: string | null | undefined): string | null {
  if (!url) return null
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : null
  } catch {
    return null
  }
}

function interpolate(template: string, ctx: ReminderTemplateContext): string {
  return template
    .replaceAll('{{invoiceNumber}}', ctx.invoiceNumber)
    .replaceAll('{{dueDate}}', ctx.dueDate)
    .replaceAll('{{currency}}', ctx.currency)
    .replaceAll('{{amount}}', ctx.amount)
    .replaceAll('{{outstandingBalance}}', ctx.outstandingBalance)
    .replaceAll('{{businessName}}', ctx.businessName)
    .replaceAll('{{customerName}}', ctx.customerName)
}

export function renderReminderEmail(ctx: ReminderTemplateContext): RenderedReminderEmail {
  const preset = STAGE_PRESETS[Math.min(Math.max(ctx.stage, 1), 5)] ?? STAGE_PRESETS[1]!
  const subject = ctx.customSubject?.trim()
    ? interpolate(ctx.customSubject.trim(), ctx)
    : interpolate(preset.defaultSubject, ctx)

  const bodyLead = ctx.customMessage?.trim()
    ? interpolate(ctx.customMessage.trim(), ctx)
    : interpolate(preset.defaultLead, ctx)

  const publicPortalUrl = ctx.publicToken
    ? `${env.publicAppUrl}/invoice/${ctx.publicToken}`
    : null
  const paymentLink = safeHttpUrl(ctx.paymentUrl)

  const contactLine = [ctx.businessEmail, ctx.businessPhone].filter(Boolean).join(' · ')

  const textLines = [
    `Hello ${ctx.customerName},`,
    '',
    bodyLead,
    '',
    `Invoice: ${ctx.invoiceNumber}`,
    `Total Amount: ${ctx.currency} ${ctx.amount}`,
    `Outstanding Balance: ${ctx.currency} ${ctx.outstandingBalance}`,
    `Due Date: ${ctx.dueDate}`,
    ...(publicPortalUrl ? ['', `View invoice, promise a payment date, or raise a question: ${publicPortalUrl}`] : []),
    ...(paymentLink ? [`Pay online: ${paymentLink}`] : []),
    '',
    `Regards,`,
    ctx.businessName,
    contactLine,
  ]

  const html = `<!doctype html>
<html lang="en">
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #18181b; background: #f4f4f5; padding: 24px; margin: 0;">
  <div style="max-width: 560px; margin: 0 auto; background: #ffffff; border: 1px solid #e4e4e7; border-radius: 12px; padding: 28px;">
    <p style="margin: 0 0 16px; font-size: 14px; color: #52525b;">${escapeHtml(ctx.businessName)}</p>
    <h1 style="margin: 0 0 16px; font-size: 18px; color: #18181b;">${escapeHtml(subject)}</h1>
    <p style="margin: 0 0 14px; font-size: 14px; line-height: 1.6;">Hello ${escapeHtml(ctx.customerName)},</p>
    <p style="margin: 0 0 20px; font-size: 14px; line-height: 1.6; white-space: pre-wrap;">${escapeHtml(bodyLead)}</p>
    <div style="background: #f4f4f5; border-radius: 8px; padding: 16px; margin-bottom: 20px; font-size: 13px;">
      <p style="margin: 0 0 6px;"><strong>Invoice:</strong> ${escapeHtml(ctx.invoiceNumber)}</p>
      <p style="margin: 0 0 6px;"><strong>Invoice Amount:</strong> ${escapeHtml(ctx.currency)} ${escapeHtml(ctx.amount)}</p>
      <p style="margin: 0 0 6px;"><strong>Outstanding Balance:</strong> ${escapeHtml(ctx.currency)} ${escapeHtml(ctx.outstandingBalance)}</p>
      <p style="margin: 0;"><strong>Due Date:</strong> ${escapeHtml(ctx.dueDate)}</p>
    </div>
    ${
      publicPortalUrl
        ? `<p style="margin: 0 0 12px;"><a href="${escapeHtml(publicPortalUrl)}" style="display: inline-block; background: #4f46e5; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 8px; font-size: 14px; font-weight: 600;">View Invoice</a></p>`
        : ''
    }
    ${
      paymentLink
        ? `<p style="margin: 0 0 16px; font-size: 13px;">Payment link: <a href="${escapeHtml(paymentLink)}" style="color: #4f46e5;">${escapeHtml(paymentLink)}</a></p>`
        : `<p style="margin: 0 0 16px; font-size: 13px; color: #52525b;">Please reply to ${escapeHtml(ctx.businessEmail)} if you need payment instructions.</p>`
    }
    <hr style="border: none; border-top: 1px solid #e4e4e7; margin: 20px 0;" />
    <p style="margin: 0; font-size: 12px; color: #71717a;">${escapeHtml(ctx.businessName)} · ${escapeHtml(contactLine)}</p>
  </div>
</body>
</html>`

  return {
    stageTitle: preset.title,
    subject,
    html,
    text: textLines.join('\n'),
  }
}
