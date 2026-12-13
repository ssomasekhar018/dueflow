import { cn } from 'cn'
import type { InvoiceStatus, PaymentVerificationStatus, ReminderStatus } from '@/types/api'

type BadgeTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger'

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: 'bg-muted text-muted-foreground border-border',
  info: 'bg-blue-500/10 text-blue-700 border-blue-500/25 dark:text-blue-300',
  success: 'bg-emerald-500/10 text-emerald-700 border-emerald-500/25 dark:text-emerald-300',
  warning: 'bg-amber-500/10 text-amber-700 border-amber-500/25 dark:text-amber-300',
  danger: 'bg-destructive/10 text-destructive border-destructive/25',
}

export function StatusBadge({
  label,
  tone = 'neutral',
  className,
}: {
  label: string
  tone?: BadgeTone
  className?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
        TONE_CLASSES[tone],
        className,
      )}
    >
      {label}
    </span>
  )
}

const INVOICE_TONE: Record<InvoiceStatus, BadgeTone> = {
  DRAFT: 'neutral',
  PENDING: 'info',
  PARTIALLY_PAID: 'warning',
  PAID: 'success',
  OVERDUE: 'danger',
  DISPUTED: 'danger',
  CANCELLED: 'neutral',
}

export function InvoiceStatusBadge({ status }: { status: InvoiceStatus }) {
  return <StatusBadge label={status.replace('_', ' ')} tone={INVOICE_TONE[status]} />
}

const REMINDER_TONE: Record<ReminderStatus, BadgeTone> = {
  DRAFT: 'neutral',
  PENDING_APPROVAL: 'warning',
  APPROVED: 'info',
  SCHEDULED: 'info',
  PAUSED: 'neutral',
  SENT: 'success',
  FAILED: 'danger',
  CANCELLED: 'neutral',
}

export function ReminderStatusBadge({ status }: { status: ReminderStatus }) {
  return <StatusBadge label={status.replace('_', ' ')} tone={REMINDER_TONE[status]} />
}

const PAYMENT_TONE: Record<PaymentVerificationStatus, BadgeTone> = {
  PENDING: 'warning',
  VERIFIED: 'success',
  FAILED: 'danger',
}

export function PaymentStatusBadge({ status }: { status: PaymentVerificationStatus }) {
  const label = status === 'PENDING' ? 'Pending verification' : status === 'VERIFIED' ? 'Verified' : 'Failed'
  return <StatusBadge label={label} tone={PAYMENT_TONE[status]} />
}
