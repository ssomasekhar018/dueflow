import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Check, Eye, PauseCircle, PlayCircle, Plus, XCircle } from 'lucide-react'
import { listInvoices } from '@/api/invoice.api'
import {
  approveReminder,
  cancelReminder,
  createReminder,
  listReminders,
  pauseReminder,
  previewReminder,
  resumeReminder,
  updateReminder,
} from '@/api/reminder.api'
import { ReminderStatusBadge, StatusBadge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ConfirmDialog, Modal } from '@/components/ui/dialog'
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/state-blocks'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/contexts/ToastContext'
import { formatDateTime } from '@/lib/format'
import type { Invoice, Reminder, ReminderPreview, ReminderStatus } from '@/types/api'

const STATUS_OPTIONS: ReminderStatus[] = [
  'DRAFT',
  'PENDING_APPROVAL',
  'APPROVED',
  'SCHEDULED',
  'PAUSED',
  'SENT',
  'FAILED',
  'CANCELLED',
]

export function RemindersPage() {
  const { business } = useAuth()
  const { toast } = useToast()

  const [reminders, setReminders] = useState<Reminder[]>([])
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [status, setStatus] = useState<ReminderStatus | ''>('')
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Reminder | null>(null)
  const [previewTarget, setPreviewTarget] = useState<Reminder | null>(null)
  const [previewData, setPreviewData] = useState<ReminderPreview | null>(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [confirmAction, setConfirmAction] = useState<{
    type: 'pause' | 'cancel'
    reminder: Reminder
  } | null>(null)
  const [actionLoading, setActionLoading] = useState(false)

  const load = useCallback(async () => {
    if (!business) return
    setLoading(true)
    setError(null)
    try {
      const [remRes, invRes] = await Promise.all([
        listReminders({ page, limit: 15, status: status || undefined }),
        listInvoices({ limit: 100 }),
      ])
      setReminders(remRes.items)
      setTotalPages(Math.max(1, remRes.pagination.totalPages))
      setInvoices(invRes.items.filter((i) => i.status !== 'PAID' && i.status !== 'CANCELLED'))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load reminders.')
    } finally {
      setLoading(false)
    }
  }, [business, page, status])

  useEffect(() => {
    void load()
  }, [load])

  async function openPreview(reminder: Reminder) {
    setPreviewTarget(reminder)
    setPreviewData(null)
    setPreviewLoading(true)
    try {
      const data = await previewReminder(reminder.id)
      setPreviewData(data)
    } catch (err) {
      toast({
        title: 'Unable to load preview',
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      })
      setPreviewTarget(null)
    } finally {
      setPreviewLoading(false)
    }
  }

  async function handleApprove(reminder: Reminder) {
    try {
      await approveReminder(reminder.id, true)
      toast({ title: `Reminder stage ${reminder.stage} approved & scheduled`, variant: 'success' })
      void load()
    } catch (err) {
      toast({
        title: 'Approval failed',
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      })
    }
  }

  async function handleResume(reminder: Reminder) {
    try {
      await resumeReminder(reminder.id)
      toast({ title: `Reminder stage ${reminder.stage} resumed`, variant: 'success' })
      void load()
    } catch (err) {
      toast({
        title: 'Resume failed',
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      })
    }
  }

  async function handleConfirmAction() {
    if (!confirmAction) return
    setActionLoading(true)
    try {
      if (confirmAction.type === 'pause') {
        await pauseReminder(confirmAction.reminder.id)
        toast({ title: `Reminder paused for ${confirmAction.reminder.invoiceNumber}`, variant: 'success' })
      } else {
        await cancelReminder(confirmAction.reminder.id)
        toast({ title: `Reminder cancelled for ${confirmAction.reminder.invoiceNumber}`, variant: 'success' })
      }
      setConfirmAction(null)
      void load()
    } catch (err) {
      toast({
        title: 'Action failed',
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      })
    } finally {
      setActionLoading(false)
    }
  }

  if (!business) {
    return (
      <EmptyState
        title="Business profile required"
        description="Set up your business profile in Settings before managing reminders."
      />
    )
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as ReminderStatus | '')
              setPage(1)
            }}
            aria-label="Filter reminders by status"
            className="h-9 rounded-lg border border-input bg-card px-3 text-sm outline-none"
          >
            <option value="">All statuses</option>
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt.replace('_', ' ')}
              </option>
            ))}
          </select>
          <span className="text-xs text-muted-foreground">
            Timezone: <strong className="font-medium">{business.timezone}</strong> · Only approved
            reminders are sent by the worker.
          </span>
        </div>

        <Button
          type="button"
          onClick={() => {
            setEditing(null)
            setFormOpen(true)
          }}
        >
          <Plus className="size-4" />
          New Reminder
        </Button>
      </div>

      {loading ? (
        <LoadingState label="Loading reminders…" />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : reminders.length === 0 ? (
        <EmptyState
          title="No reminders found"
          description="Create a reminder stage for an open invoice."
          actionLabel="Create reminder"
          onAction={() => {
            setEditing(null)
            setFormOpen(true)
          }}
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/40 text-xs font-medium text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Invoice</th>
                  <th className="px-4 py-3">Stage</th>
                  <th className="px-4 py-3">Scheduled</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Delivery / Retries</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {reminders.map((rem) => {
                  const locked = rem.status === 'SENT' || rem.status === 'CANCELLED'
                  const canApprove =
                    rem.status === 'DRAFT' ||
                    rem.status === 'PENDING_APPROVAL' ||
                    rem.status === 'FAILED'
                  const canPause = rem.status === 'SCHEDULED' || rem.status === 'APPROVED'
                  const canResume = rem.status === 'PAUSED' && rem.approvedAt !== null
                  return (
                    <tr key={rem.id} className="hover:bg-muted/25">
                      <td className="px-4 py-3">
                        <p className="font-medium">{rem.invoiceNumber}</p>
                        <p className="max-w-xs truncate text-xs text-muted-foreground">
                          {rem.subject}
                        </p>
                      </td>
                      <td className="px-4 py-3">Stage {rem.stage}</td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {formatDateTime(rem.scheduledAt)}
                      </td>
                      <td className="px-4 py-3">
                        <ReminderStatusBadge status={rem.status} />
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <div className="space-y-0.5">
                          <StatusBadge
                            label={rem.deliveryStatus ?? 'PENDING'}
                            tone={
                              rem.deliveryStatus === 'SENT'
                                ? 'success'
                                : rem.deliveryStatus === 'FAILED'
                                  ? 'danger'
                                  : 'neutral'
                            }
                          />
                          {rem.retryCount > 0 && (
                            <p className="text-muted-foreground">Retries: {rem.retryCount}</p>
                          )}
                          {rem.lastAttemptAt && (
                            <p className="text-muted-foreground">
                              Last: {formatDateTime(rem.lastAttemptAt)}
                            </p>
                          )}
                          {rem.failureReason && (
                            <p className="max-w-48 truncate text-destructive" title={rem.failureReason}>
                              {rem.failureReason}
                            </p>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            onClick={() => void openPreview(rem)}
                            title="Preview email"
                          >
                            <Eye className="size-3.5" />
                            Preview
                          </Button>
                          {canApprove && (
                            <Button
                              type="button"
                              size="xs"
                              onClick={() => void handleApprove(rem)}
                              title="Approve and schedule"
                            >
                              <Check className="size-3.5" />
                              Approve
                            </Button>
                          )}
                          {!locked && (
                            <Button
                              type="button"
                              variant="outline"
                              size="xs"
                              onClick={() => {
                                setEditing(rem)
                                setFormOpen(true)
                              }}
                            >
                              Edit
                            </Button>
                          )}
                          {canPause && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="xs"
                              onClick={() => setConfirmAction({ type: 'pause', reminder: rem })}
                            >
                              <PauseCircle className="size-3.5" />
                              Pause
                            </Button>
                          )}
                          {canResume && (
                            <Button
                              type="button"
                              variant="outline"
                              size="xs"
                              onClick={() => void handleResume(rem)}
                            >
                              <PlayCircle className="size-3.5" />
                              Resume
                            </Button>
                          )}
                          {!locked && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="xs"
                              onClick={() => setConfirmAction({ type: 'cancel', reminder: rem })}
                              title="Cancel reminder"
                            >
                              <XCircle className="size-3.5 text-destructive" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs text-muted-foreground">
            <span>
              Page {page} of {totalPages}
            </span>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </Button>
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </div>
      )}

      <ReminderFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        reminder={editing}
        invoices={invoices}
        onSaved={() => {
          setFormOpen(false)
          void load()
        }}
      />

      <Modal
        open={previewTarget !== null}
        onClose={() => setPreviewTarget(null)}
        title={previewTarget ? `Email Preview · ${previewTarget.invoiceNumber}` : 'Preview'}
        description={previewData?.stageTitle}
      >
        {previewLoading ? (
          <LoadingState label="Rendering preview…" />
        ) : previewData ? (
          <div className="space-y-4 text-sm">
            <div className="rounded-lg bg-muted/40 p-3">
              <p className="text-xs text-muted-foreground">Subject</p>
              <p className="font-semibold">{previewData.subject}</p>
            </div>
            <div className="max-h-80 overflow-y-auto rounded-lg border border-border bg-white p-4 text-xs text-zinc-800 whitespace-pre-wrap">
              {previewData.text}
            </div>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={confirmAction !== null}
        onClose={() => setConfirmAction(null)}
        onConfirm={handleConfirmAction}
        title={confirmAction?.type === 'pause' ? 'Pause reminder?' : 'Cancel reminder?'}
        description={
          confirmAction?.type === 'pause'
            ? `Pausing stops delivery for ${confirmAction.reminder.invoiceNumber} until resumed.`
            : `Cancelling permanently disables this reminder for ${confirmAction?.reminder.invoiceNumber ?? ''}.`
        }
        confirmLabel={confirmAction?.type === 'pause' ? 'Pause' : 'Cancel reminder'}
        destructive={confirmAction?.type === 'cancel'}
        loading={actionLoading}
      />
    </div>
  )
}

function ReminderFormModal({
  open,
  onClose,
  reminder,
  invoices,
  onSaved,
}: {
  open: boolean
  onClose: () => void
  reminder: Reminder | null
  invoices: Invoice[]
  onSaved: () => void
}) {
  const { toast } = useToast()
  const [invoiceId, setInvoiceId] = useState('')
  const [stage, setStage] = useState(1)
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [scheduledAt, setScheduledAt] = useState('')
  const [status, setStatus] = useState<
    'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'SCHEDULED' | 'PAUSED' | 'CANCELLED'
  >('DRAFT')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setError(null)
    if (reminder) {
      setInvoiceId(reminder.invoiceId)
      setStage(reminder.stage)
      setSubject(reminder.subject)
      setMessage(reminder.message)
      setScheduledAt(reminder.scheduledAt.slice(0, 16))
      setStatus(
        reminder.status === 'SENT' || reminder.status === 'FAILED' ? 'DRAFT' : reminder.status,
      )
    } else {
      const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 16)
      setInvoiceId(invoices[0]?.id ?? '')
      setStage(1)
      setSubject('Friendly reminder: Invoice {{invoiceNumber}} is due on {{dueDate}}')
      setMessage(
        'This is a friendly reminder that invoice {{invoiceNumber}} for {{currency}} {{outstandingBalance}} is due on {{dueDate}}.',
      )
      setScheduledAt(tomorrow)
      setStatus('DRAFT')
    }
  }, [open, reminder, invoices])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setSaving(true)
    try {
      const isoDate = new Date(scheduledAt).toISOString()
      if (reminder) {
        await updateReminder(reminder.id, {
          stage,
          subject: subject.trim(),
          message: message.trim(),
          scheduledAt: isoDate,
          status,
        })
        toast({ title: 'Reminder updated', variant: 'success' })
      } else {
        await createReminder({
          invoiceId,
          stage,
          subject: subject.trim(),
          message: message.trim(),
          scheduledAt: isoDate,
          status,
        })
        toast({ title: 'Reminder created', variant: 'success' })
      }
      onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save reminder.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={reminder ? 'Edit Reminder' : 'Create Reminder'}>
      {error && (
        <div className="mb-4 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      <form onSubmit={handleSubmit} className="space-y-3.5 text-sm">
        {!reminder && (
          <div>
            <label className="block font-medium">Invoice</label>
            <select
              required
              value={invoiceId}
              onChange={(e) => setInvoiceId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2"
            >
              {invoices.length === 0 && <option value="">No open invoices</option>}
              {invoices.map((inv) => (
                <option key={inv.id} value={inv.id}>
                  {inv.invoiceNumber} — {inv.customer.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block font-medium">Stage (1–5)</label>
            <input
              required
              type="number"
              min={1}
              max={20}
              value={stage}
              onChange={(e) => setStage(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-medium">Status</label>
            <select
              value={status}
              onChange={(e) =>
                setStatus(
                  e.target.value as
                    | 'DRAFT'
                    | 'PENDING_APPROVAL'
                    | 'APPROVED'
                    | 'SCHEDULED'
                    | 'PAUSED'
                    | 'CANCELLED',
                )
              }
              className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2"
            >
              <option value="DRAFT">Draft</option>
              <option value="PENDING_APPROVAL">Pending approval</option>
              <option value="APPROVED">Approved</option>
              <option value="SCHEDULED">Scheduled</option>
              <option value="PAUSED">Paused</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block font-medium">Scheduled Date &amp; Time</label>
          <input
            required
            type="datetime-local"
            value={scheduledAt}
            onChange={(e) => setScheduledAt(e.target.value)}
            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2"
          />
        </div>

        <div>
          <label className="block font-medium">Subject</label>
          <input
            required
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2"
          />
        </div>

        <div>
          <label className="block font-medium">Message</label>
          <textarea
            required
            rows={4}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving || (!reminder && invoices.length === 0)}>
            {saving ? 'Saving…' : reminder ? 'Save changes' : 'Create reminder'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
