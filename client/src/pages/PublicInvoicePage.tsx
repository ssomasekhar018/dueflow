import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import {
  AlertTriangle,
  Building2,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  Mail,
  Phone,
  ReceiptText,
  ShieldAlert,
} from 'lucide-react'
import {
  getPublicInvoice,
  submitInvoiceDispute,
  submitPaymentPromise,
} from '@/api/public-invoice.api'
import { InvoiceStatusBadge, StatusBadge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Modal } from '@/components/ui/dialog'
import { ErrorState, LoadingState } from '@/components/ui/state-blocks'
import { formatCurrency, formatDate, formatDateTime } from '@/lib/format'
import type { PublicInvoice } from '@/types/api'

export function PublicInvoicePage() {
  const { token = '' } = useParams<{ token: string }>()
  const [invoice, setInvoice] = useState<PublicInvoice | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [promiseOpen, setPromiseOpen] = useState(false)
  const [disputeOpen, setDisputeOpen] = useState(false)
  const [banner, setBanner] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!token) {
      setError('Invalid invoice link.')
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      const data = await getPublicInvoice(token)
      setInvoice(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load invoice.')
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => {
    void load()
  }, [load])

  const canInteract =
    invoice !== null &&
    invoice.status !== 'PAID' &&
    invoice.status !== 'CANCELLED' &&
    invoice.status !== 'DRAFT'

  const canPromise = canInteract && invoice.status !== 'DISPUTED'
  const canDispute =
    canInteract &&
    invoice.status !== 'DISPUTED' &&
    !invoice.disputes.some((d) => d.status === 'OPEN' || d.status === 'UNDER_REVIEW')

  return (
    <div className="min-h-svh bg-muted/30 text-foreground">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <ReceiptText className="size-4" />
            </div>
            <span className="text-base font-semibold tracking-tight">DueFlow</span>
          </div>
          <span className="text-xs text-muted-foreground">Customer Invoice Portal</span>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        {loading ? (
          <LoadingState label="Loading invoice…" />
        ) : error || !invoice ? (
          <ErrorState message={error ?? 'Invoice not found.'} onRetry={load} />
        ) : (
          <div className="space-y-6">
            {banner && (
              <div
                role="status"
                className="flex items-center gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-800 dark:text-emerald-300"
              >
                <CheckCircle2 className="size-4 shrink-0" />
                <span>{banner}</span>
              </div>
            )}

            {/* Invoice Card */}
            <div className="rounded-2xl border border-border bg-card p-6 shadow-xs sm:p-8">
              <div className="flex flex-col justify-between gap-6 border-b border-border pb-6 sm:flex-row sm:items-start">
                <div className="space-y-2">
                  <div className="flex items-center gap-2.5">
                    {invoice.business.logoUrl ? (
                      <img
                        src={invoice.business.logoUrl}
                        alt={invoice.business.businessName}
                        className="size-10 rounded-lg border border-border object-cover"
                      />
                    ) : (
                      <div className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Building2 className="size-5" />
                      </div>
                    )}
                    <div>
                      <h1 className="text-lg font-semibold">{invoice.business.businessName}</h1>
                      <p className="text-xs text-muted-foreground">{invoice.business.email}</p>
                    </div>
                  </div>
                  <div className="space-y-0.5 text-xs text-muted-foreground">
                    {invoice.business.phone && (
                      <p className="flex items-center gap-1.5">
                        <Phone className="size-3" /> {invoice.business.phone}
                      </p>
                    )}
                    {invoice.business.address && <p>{invoice.business.address}</p>}
                  </div>
                </div>

                <div className="space-y-1.5 sm:text-right">
                  <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                    Invoice
                  </p>
                  <p className="text-2xl font-semibold tracking-tight">{invoice.invoiceNumber}</p>
                  <div className="flex sm:justify-end">
                    <InvoiceStatusBadge status={invoice.status} />
                  </div>
                </div>
              </div>

              {/* Parties & Dates */}
              <div className="grid gap-6 border-b border-border py-6 sm:grid-cols-2">
                <div>
                  <p className="text-xs font-medium text-muted-foreground uppercase">Billed To</p>
                  <p className="mt-1.5 font-medium">{invoice.customer.name}</p>
                  {invoice.customer.companyName && (
                    <p className="text-sm text-muted-foreground">{invoice.customer.companyName}</p>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-4 text-sm sm:text-right">
                  <div>
                    <p className="text-xs font-medium text-muted-foreground uppercase">Issue Date</p>
                    <p className="mt-1 font-medium">{formatDate(invoice.issueDate)}</p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-muted-foreground uppercase">Due Date</p>
                    <p className="mt-1 font-medium">{formatDate(invoice.dueDate)}</p>
                  </div>
                </div>
              </div>

              {/* Description */}
              {invoice.description && (
                <div className="border-b border-border py-5">
                  <p className="text-xs font-medium text-muted-foreground uppercase">Description</p>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">
                    {invoice.description}
                  </p>
                </div>
              )}

              {/* Totals */}
              <div className="grid gap-4 rounded-xl bg-muted/40 p-4 sm:grid-cols-3 sm:p-5 my-6">
                <div>
                  <p className="text-xs text-muted-foreground">Total Amount</p>
                  <p className="mt-1 text-lg font-semibold">
                    {formatCurrency(invoice.amount, invoice.currency)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Amount Paid</p>
                  <p className="mt-1 text-lg font-semibold text-emerald-700 dark:text-emerald-400">
                    {formatCurrency(invoice.amountPaid, invoice.currency)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Remaining Balance</p>
                  <p className="mt-1 text-xl font-bold">
                    {formatCurrency(invoice.remaining, invoice.currency)}
                  </p>
                </div>
              </div>

              {/* Payment Instructions & Actions */}
              <div className="space-y-4">
                {invoice.status === 'PAID' ? (
                  <div className="flex items-center gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-800 dark:text-emerald-300">
                    <CheckCircle2 className="size-4 shrink-0" />
                    <span>This invoice has been paid in full. Thank you!</span>
                  </div>
                ) : invoice.status === 'CANCELLED' ? (
                  <div className="flex items-center gap-2.5 rounded-xl border border-border bg-muted/50 p-4 text-sm text-muted-foreground">
                    <AlertTriangle className="size-4 shrink-0" />
                    <span>This invoice has been cancelled. No payment is required.</span>
                  </div>
                ) : (
                  <>
                    <div className="rounded-xl border border-border bg-background p-4 text-sm">
                      <p className="font-medium">Payment Instructions</p>
                      {invoice.paymentUrl ? (
                        <p className="mt-1 text-xs text-muted-foreground">
                          Use the Pay Now button below to complete payment via the business&apos;s
                          external payment link. Payment verification is updated by{' '}
                          {invoice.business.businessName}.
                        </p>
                      ) : (
                        <p className="mt-1 text-xs text-muted-foreground">
                          Please contact{' '}
                          <a
                            href={`mailto:${invoice.business.email}`}
                            className="font-medium text-primary hover:underline"
                          >
                            <Mail className="mr-1 inline size-3" />
                            {invoice.business.email}
                          </a>{' '}
                          for payment details and quote invoice {invoice.invoiceNumber}.
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-3">
                      {invoice.paymentUrl && canInteract && (
                        <Button asChild size="lg">
                          <a
                            href={invoice.paymentUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Pay Now
                            <ExternalLink className="size-4" />
                          </a>
                        </Button>
                      )}
                      {canPromise && (
                        <Button
                          type="button"
                          variant="outline"
                          size="lg"
                          onClick={() => setPromiseOpen(true)}
                        >
                          <CalendarClock className="size-4" />
                          Promise a Payment Date
                        </Button>
                      )}
                      {canDispute && (
                        <Button
                          type="button"
                          variant="outline"
                          size="lg"
                          onClick={() => setDisputeOpen(true)}
                        >
                          <ShieldAlert className="size-4" />
                          Dispute Invoice
                        </Button>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Recorded Customer Commitments / Disputes */}
            {(invoice.paymentPromises.length > 0 || invoice.disputes.length > 0) && (
              <div className="grid gap-6 sm:grid-cols-2">
                {invoice.paymentPromises.length > 0 && (
                  <section className="rounded-xl border border-border bg-card p-5">
                    <h2 className="text-sm font-semibold">Payment Promises</h2>
                    <div className="mt-3 space-y-2.5">
                      {invoice.paymentPromises.map((p, idx) => (
                        <div key={idx} className="rounded-lg bg-muted/40 p-3 text-sm">
                          <div className="flex items-center justify-between">
                            <span className="font-medium">{formatDate(p.promisedDate)}</span>
                            <StatusBadge label={p.status} tone="info" />
                          </div>
                          {p.customerNote && (
                            <p className="mt-1 text-xs text-muted-foreground">{p.customerNote}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {invoice.disputes.length > 0 && (
                  <section className="rounded-xl border border-border bg-card p-5">
                    <h2 className="text-sm font-semibold">Dispute Status</h2>
                    <div className="mt-3 space-y-2.5">
                      {invoice.disputes.map((d, idx) => (
                        <div key={idx} className="rounded-lg bg-destructive/5 p-3 text-sm">
                          <div className="flex items-center justify-between">
                            <span className="font-medium">{d.reason}</span>
                            <StatusBadge label={d.status} tone="danger" />
                          </div>
                          <p className="mt-1 text-xs text-muted-foreground">{d.description}</p>
                          <p className="mt-1 text-[11px] text-muted-foreground">
                            Submitted {formatDateTime(d.createdAt)}
                          </p>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            )}
          </div>
        )}
      </main>

      <PromiseModal
        open={promiseOpen}
        token={token}
        onClose={() => setPromiseOpen(false)}
        onSubmitted={(msg) => {
          setPromiseOpen(false)
          setBanner(msg)
          void load()
        }}
      />

      <DisputeModal
        open={disputeOpen}
        token={token}
        onClose={() => setDisputeOpen(false)}
        onSubmitted={(msg) => {
          setDisputeOpen(false)
          setBanner(msg)
          void load()
        }}
      />
    </div>
  )
}

function PromiseModal({
  open,
  token,
  onClose,
  onSubmitted,
}: {
  open: boolean
  token: string
  onClose: () => void
  onSubmitted: (message: string) => void
}) {
  const today = new Date().toISOString().slice(0, 10)
  const [promisedDate, setPromisedDate] = useState(today)
  const [customerNote, setCustomerNote] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setError(null)
    setPromisedDate(today)
    setCustomerNote('')
  }, [open, today])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (promisedDate < today) {
      setError('Please select today or a future payment date.')
      return
    }
    setError(null)
    setSubmitting(true)
    try {
      await submitPaymentPromise(token, {
        promisedDate,
        customerNote: customerNote.trim() || undefined,
      })
      onSubmitted(`Payment promise recorded for ${formatDate(promisedDate)}.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit payment promise.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Promise a Payment Date"
      description="Let the business know when you plan to pay this invoice."
    >
      {error && (
        <div className="mb-4 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      <form onSubmit={handleSubmit} className="space-y-4 text-sm">
        <div>
          <label htmlFor="promise-date" className="block font-medium">
            Promised Payment Date
          </label>
          <input
            id="promise-date"
            type="date"
            required
            min={today}
            value={promisedDate}
            onChange={(e) => setPromisedDate(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-input bg-background px-3 py-2"
          />
        </div>
        <div>
          <label htmlFor="promise-note" className="block font-medium">
            Note (optional)
          </label>
          <textarea
            id="promise-note"
            rows={3}
            maxLength={1000}
            value={customerNote}
            onChange={(e) => setCustomerNote(e.target.value)}
            placeholder="e.g., Processing via NEFT on Friday"
            className="mt-1.5 w-full rounded-lg border border-input bg-background px-3 py-2"
          />
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting ? 'Submitting…' : 'Submit Promise'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

function DisputeModal({
  open,
  token,
  onClose,
  onSubmitted,
}: {
  open: boolean
  token: string
  onClose: () => void
  onSubmitted: (message: string) => void
}) {
  const [reason, setReason] = useState('')
  const [description, setDescription] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setError(null)
    setReason('')
    setDescription('')
  }, [open])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (reason.trim().length < 3) {
      setError('Please provide a clear dispute reason.')
      return
    }
    setError(null)
    setSubmitting(true)
    try {
      await submitInvoiceDispute(token, {
        reason: reason.trim(),
        description: description.trim() || undefined,
      })
      onSubmitted('Your dispute has been submitted and the business has been notified.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit dispute.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Dispute Invoice"
      description="Provide details about why this invoice is being disputed."
    >
      {error && (
        <div className="mb-4 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      <form onSubmit={handleSubmit} className="space-y-4 text-sm">
        <div>
          <label htmlFor="dispute-reason" className="block font-medium">
            Reason
          </label>
          <input
            id="dispute-reason"
            required
            minLength={3}
            maxLength={160}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g., Incorrect billed amount or scope mismatch"
            className="mt-1.5 w-full rounded-lg border border-input bg-background px-3 py-2"
          />
        </div>
        <div>
          <label htmlFor="dispute-desc" className="block font-medium">
            Details (optional)
          </label>
          <textarea
            id="dispute-desc"
            rows={4}
            maxLength={2000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Share any supporting details for the business owner"
            className="mt-1.5 w-full rounded-lg border border-input bg-background px-3 py-2"
          />
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="destructive" disabled={submitting}>
            {submitting ? 'Submitting…' : 'Submit Dispute'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
