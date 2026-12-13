import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Plus } from 'lucide-react'
import { listInvoices } from '@/api/invoice.api'
import { listPayments, recordPayment } from '@/api/payment.api'
import { PaymentStatusBadge, StatusBadge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Modal } from '@/components/ui/dialog'
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/state-blocks'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/contexts/ToastContext'
import { decimalRemaining, formatCurrency, formatDateTime } from '@/lib/format'
import type { Invoice, Payment } from '@/types/api'

const PAYABLE_STATUSES = ['PENDING', 'PARTIALLY_PAID', 'OVERDUE', 'DISPUTED']

export function PaymentsPage() {
  const { business } = useAuth()
  const { toast } = useToast()

  const [payments, setPayments] = useState<Payment[]>([])
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [invoiceId, setInvoiceId] = useState('')
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [formOpen, setFormOpen] = useState(false)
  const [selected, setSelected] = useState<Payment | null>(null)

  const load = useCallback(async () => {
    if (!business) return
    setLoading(true)
    setError(null)
    try {
      const [payRes, invRes] = await Promise.all([
        listPayments({ page, limit: 15, invoiceId: invoiceId || undefined }),
        listInvoices({ limit: 100 }),
      ])
      setPayments(payRes.items)
      setTotalPages(Math.max(1, payRes.pagination.totalPages))
      setInvoices(invRes.items)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load payments.')
    } finally {
      setLoading(false)
    }
  }, [business, page, invoiceId])

  useEffect(() => {
    void load()
  }, [load])

  if (!business) {
    return (
      <EmptyState
        title="Business profile required"
        description="Set up your business profile in Settings before recording payments."
      />
    )
  }

  const payableInvoices = invoices.filter((inv) => PAYABLE_STATUSES.includes(inv.status))

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <select
            value={invoiceId}
            onChange={(e) => {
              setInvoiceId(e.target.value)
              setPage(1)
            }}
            aria-label="Filter payments by invoice"
            className="h-9 rounded-lg border border-input bg-card px-3 text-sm outline-none"
          >
            <option value="">All invoices</option>
            {invoices.map((inv) => (
              <option key={inv.id} value={inv.id}>
                {inv.invoiceNumber} — {inv.customer.name}
              </option>
            ))}
          </select>
          <span className="text-xs text-muted-foreground">
            Manually recorded payments start as Pending verification.
          </span>
        </div>

        <Button type="button" onClick={() => setFormOpen(true)}>
          <Plus className="size-4" />
          Record Payment
        </Button>
      </div>

      {loading ? (
        <LoadingState label="Loading payments…" />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : payments.length === 0 ? (
        <EmptyState
          title="No payments recorded"
          description="Record a manual payment against an open invoice."
          actionLabel="Record payment"
          onAction={() => setFormOpen(true)}
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/40 text-xs font-medium text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Invoice</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3">Reference</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Verification</th>
                  <th className="px-4 py-3 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {payments.map((pay) => (
                  <tr key={pay.id} className="hover:bg-muted/25">
                    <td className="px-4 py-3 font-medium">{pay.invoiceNumber}</td>
                    <td className="px-4 py-3 font-semibold">
                      {formatCurrency(pay.amount, pay.currency)}
                    </td>
                    <td className="px-4 py-3">{pay.paymentMethod}</td>
                    <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                      {pay.transactionReference ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {formatDateTime(pay.paymentDate)}
                    </td>
                    <td className="px-4 py-3">
                      <PaymentStatusBadge status={pay.verificationStatus} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button type="button" variant="ghost" size="xs" onClick={() => setSelected(pay)}>
                        View
                      </Button>
                    </td>
                  </tr>
                ))}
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

      <RecordPaymentModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        invoices={payableInvoices}
        onSaved={() => {
          setFormOpen(false)
          toast({ title: 'Payment recorded (pending verification)', variant: 'success' })
          void load()
        }}
      />

      <Modal
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={selected ? `Payment for ${selected.invoiceNumber}` : ''}
      >
        {selected && (
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-3 rounded-lg bg-muted/40 p-3.5">
              <div>
                <p className="text-xs text-muted-foreground">Amount</p>
                <p className="font-semibold">{formatCurrency(selected.amount, selected.currency)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Method</p>
                <p>{selected.paymentMethod}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Transaction Reference</p>
                <p className="font-mono text-xs">{selected.transactionReference ?? '—'}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Payment Date</p>
                <p>{formatDateTime(selected.paymentDate)}</p>
              </div>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">Verification Status</span>
              <PaymentStatusBadge status={selected.verificationStatus} />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">Source</span>
              <StatusBadge label={selected.source} tone="neutral" />
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}

function RecordPaymentModal({
  open,
  onClose,
  invoices,
  onSaved,
}: {
  open: boolean
  onClose: () => void
  invoices: Invoice[]
  onSaved: () => void
}) {
  const [invoiceId, setInvoiceId] = useState('')
  const [amount, setAmount] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('UPI')
  const [transactionReference, setTransactionReference] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setError(null)
    const first = invoices[0]
    setInvoiceId(first?.id ?? '')
    setAmount(first ? decimalRemaining(first.amount, first.amountPaid).toFixed(2) : '')
    setPaymentMethod('UPI')
    setTransactionReference('')
  }, [open, invoices])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setSaving(true)
    try {
      await recordPayment({
        invoiceId,
        amount: amount.trim(),
        paymentMethod: paymentMethod.trim(),
        transactionReference: transactionReference.trim() || undefined,
      })
      onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record payment.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Record Manual Payment"
      description="Recorded payments are marked as pending verification and update the remaining invoice balance."
    >
      {error && (
        <div className="mb-4 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      <form onSubmit={handleSubmit} className="space-y-3.5 text-sm">
        <div>
          <label className="block font-medium">Payable Invoice</label>
          <select
            required
            value={invoiceId}
            onChange={(e) => {
              const nextId = e.target.value
              setInvoiceId(nextId)
              const match = invoices.find((i) => i.id === nextId)
              if (match) {
                setAmount(decimalRemaining(match.amount, match.amountPaid).toFixed(2))
              }
            }}
            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2"
          >
            {invoices.length === 0 && <option value="">No payable invoices</option>}
            {invoices.map((inv) => (
              <option key={inv.id} value={inv.id}>
                {inv.invoiceNumber} — Remaining{' '}
                {formatCurrency(decimalRemaining(inv.amount, inv.amountPaid), inv.currency)}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block font-medium">Amount</label>
            <input
              required
              type="number"
              step="0.01"
              min="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-medium">Payment Method</label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2"
            >
              <option value="UPI">UPI</option>
              <option value="BANK_TRANSFER">Bank Transfer</option>
              <option value="CARD">Card</option>
              <option value="CASH">Cash</option>
              <option value="CHEQUE">Cheque</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block font-medium">Transaction Reference (optional)</label>
          <input
            value={transactionReference}
            onChange={(e) => setTransactionReference(e.target.value)}
            placeholder="UTR / Reference ID"
            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving || invoices.length === 0}>
            {saving ? 'Recording…' : 'Record payment'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
