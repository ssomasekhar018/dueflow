import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Copy, ExternalLink, Plus, Search, Trash2 } from 'lucide-react'
import { listCustomers } from '@/api/customer.api'
import {
  createInvoice,
  deleteInvoice,
  listInvoices,
  updateInvoice,
  updateInvoiceStatus,
} from '@/api/invoice.api'
import { InvoiceStatusBadge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ConfirmDialog, Modal } from '@/components/ui/dialog'
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/state-blocks'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/contexts/ToastContext'
import { decimalRemaining, formatCurrency, formatDate } from '@/lib/format'
import type { Customer, Invoice, InvoiceStatus } from '@/types/api'

const STATUS_OPTIONS: InvoiceStatus[] = [
  'DRAFT',
  'PENDING',
  'PARTIALLY_PAID',
  'PAID',
  'OVERDUE',
  'DISPUTED',
  'CANCELLED',
]

const MANUAL_NEXT_STATUS: Record<InvoiceStatus, InvoiceStatus[]> = {
  DRAFT: ['PENDING', 'CANCELLED'],
  PENDING: ['DISPUTED', 'CANCELLED'],
  OVERDUE: ['DISPUTED', 'CANCELLED'],
  PARTIALLY_PAID: ['DISPUTED', 'CANCELLED'],
  DISPUTED: ['PENDING', 'CANCELLED'],
  PAID: [],
  CANCELLED: [],
}

export function InvoicesPage() {
  const { business } = useAuth()
  const { toast } = useToast()
  const [searchParams, setSearchParams] = useSearchParams()

  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [search, setSearch] = useState(searchParams.get('search') ?? '')
  const [status, setStatus] = useState<InvoiceStatus | ''>(
    (searchParams.get('status') as InvoiceStatus | null) ?? '',
  )
  const [customerId, setCustomerId] = useState('')
  const [dueFrom, setDueFrom] = useState('')
  const [dueTo, setDueTo] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Invoice | null>(null)
  const [selected, setSelected] = useState<Invoice | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Invoice | null>(null)
  const [deleting, setDeleting] = useState(false)

  const load = useCallback(async () => {
    if (!business) return
    setLoading(true)
    setError(null)
    try {
      const [invRes, custRes] = await Promise.all([
        listInvoices({
          page,
          limit: 15,
          search: search.trim() || undefined,
          status: status || undefined,
          customerId: customerId || undefined,
          dueFrom: dueFrom || undefined,
          dueTo: dueTo || undefined,
        }),
        listCustomers({ limit: 100 }),
      ])
      setInvoices(invRes.items)
      setTotalPages(Math.max(1, invRes.pagination.totalPages))
      setCustomers(custRes.items)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load invoices.')
    } finally {
      setLoading(false)
    }
  }, [business, page, search, status, customerId, dueFrom, dueTo])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    const nextSearch = searchParams.get('search') ?? ''
    if (nextSearch !== search) setSearch(nextSearch)
  }, [searchParams])

  async function handleStatusChange(invoice: Invoice, nextStatus: InvoiceStatus) {
    try {
      const updated = await updateInvoiceStatus(invoice.id, nextStatus)
      setSelected(updated)
      toast({ title: `Invoice ${updated.invoiceNumber} marked ${updated.status}`, variant: 'success' })
      void load()
    } catch (err) {
      toast({
        title: 'Status update failed',
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      })
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await deleteInvoice(deleteTarget.id)
      toast({ title: `Draft ${deleteTarget.invoiceNumber} deleted`, variant: 'success' })
      setDeleteTarget(null)
      setSelected(null)
      void load()
    } catch (err) {
      toast({
        title: 'Unable to delete invoice',
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      })
    } finally {
      setDeleting(false)
    }
  }

  if (!business) {
    return (
      <EmptyState
        title="Business profile required"
        description="Set up your business profile in Settings before creating invoices."
      />
    )
  }

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative min-w-52 flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(1)
                setSearchParams((prev) => {
                  if (e.target.value) prev.set('search', e.target.value)
                  else prev.delete('search')
                  return prev
                })
              }}
              placeholder="Search invoice # or customer…"
              className="h-9 w-full rounded-lg border border-input bg-card pr-3 pl-8 text-sm outline-none focus:border-ring"
            />
          </div>

          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as InvoiceStatus | '')
              setPage(1)
            }}
            aria-label="Filter by status"
            className="h-9 rounded-lg border border-input bg-card px-2.5 text-sm outline-none"
          >
            <option value="">All statuses</option>
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt.replace('_', ' ')}
              </option>
            ))}
          </select>

          <select
            value={customerId}
            onChange={(e) => {
              setCustomerId(e.target.value)
              setPage(1)
            }}
            aria-label="Filter by customer"
            className="h-9 max-w-44 rounded-lg border border-input bg-card px-2.5 text-sm outline-none"
          >
            <option value="">All customers</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={dueFrom}
            onChange={(e) => {
              setDueFrom(e.target.value)
              setPage(1)
            }}
            aria-label="Due date from"
            className="h-9 rounded-lg border border-input bg-card px-2.5 text-sm outline-none"
          />
          <input
            type="date"
            value={dueTo}
            onChange={(e) => {
              setDueTo(e.target.value)
              setPage(1)
            }}
            aria-label="Due date to"
            className="h-9 rounded-lg border border-input bg-card px-2.5 text-sm outline-none"
          />
        </div>

        <Button
          type="button"
          onClick={() => {
            setEditing(null)
            setFormOpen(true)
          }}
        >
          <Plus className="size-4" />
          New Invoice
        </Button>
      </div>

      {/* Table */}
      {loading ? (
        <LoadingState label="Loading invoices…" />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : invoices.length === 0 ? (
        <EmptyState
          title="No invoices found"
          description="Create an invoice or adjust your filters to see matching records."
          actionLabel="Create invoice"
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
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Remaining</th>
                  <th className="px-4 py-3">Due Date</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-muted/25">
                    <td className="px-4 py-3 font-medium">
                      <button
                        type="button"
                        onClick={() => setSelected(inv)}
                        className="text-primary hover:underline"
                      >
                        {inv.invoiceNumber}
                      </button>
                    </td>
                    <td className="px-4 py-3">{inv.customer.name}</td>
                    <td className="px-4 py-3">{formatCurrency(inv.amount, inv.currency)}</td>
                    <td className="px-4 py-3 font-medium">
                      {formatCurrency(decimalRemaining(inv.amount, inv.amountPaid), inv.currency)}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{formatDate(inv.dueDate)}</td>
                    <td className="px-4 py-3">
                      <InvoiceStatusBadge status={inv.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={() => setSelected(inv)}
                        >
                          View
                        </Button>
                        {inv.status !== 'PAID' && inv.status !== 'CANCELLED' && (
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() => {
                              setEditing(inv)
                              setFormOpen(true)
                            }}
                          >
                            Edit
                          </Button>
                        )}
                      </div>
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

      {/* Create / Edit Modal */}
      <InvoiceFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        invoice={editing}
        customers={customers}
        defaultCurrency={business.currency}
        onSaved={() => {
          setFormOpen(false)
          void load()
        }}
      />

      {/* Details Modal */}
      <Modal
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={selected ? `Invoice ${selected.invoiceNumber}` : ''}
        description={selected ? `Customer: ${selected.customer.name}` : undefined}
      >
        {selected && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-3 rounded-lg bg-muted/40 p-3.5">
              <div>
                <p className="text-xs text-muted-foreground">Total Amount</p>
                <p className="font-semibold">{formatCurrency(selected.amount, selected.currency)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Remaining Balance</p>
                <p className="font-semibold">
                  {formatCurrency(
                    decimalRemaining(selected.amount, selected.amountPaid),
                    selected.currency,
                  )}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Issue Date</p>
                <p>{formatDate(selected.issueDate)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Due Date</p>
                <p>{formatDate(selected.dueDate)}</p>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">Status</span>
              <InvoiceStatusBadge status={selected.status} />
            </div>

            {selected.description && (
              <div>
                <p className="text-xs font-medium text-muted-foreground">Description</p>
                <p className="mt-1 whitespace-pre-wrap text-sm">{selected.description}</p>
              </div>
            )}

            {selected.paymentUrl && (
              <div>
                <p className="text-xs font-medium text-muted-foreground">Payment URL</p>
                <a
                  href={selected.paymentUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 inline-flex items-center gap-1 text-primary hover:underline"
                >
                  {selected.paymentUrl}
                  <ExternalLink className="size-3.5" />
                </a>
              </div>
            )}

            {selected.publicToken && (
              <div className="rounded-lg border border-border bg-muted/30 p-3.5">
                <p className="text-xs font-medium text-muted-foreground">
                  Public Customer Portal Link
                </p>
                <p className="mt-1 truncate font-mono text-xs">
                  {`${window.location.origin}/invoice/${selected.publicToken}`}
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => {
                      const url = `${window.location.origin}/invoice/${selected.publicToken}`
                      void navigator.clipboard.writeText(url)
                      toast({ title: 'Public invoice link copied', variant: 'success' })
                    }}
                  >
                    <Copy className="size-3.5" />
                    Copy Link
                  </Button>
                  <Button asChild size="xs" variant="outline">
                    <a
                      href={`/invoice/${selected.publicToken}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <ExternalLink className="size-3.5" />
                      Preview Portal
                    </a>
                  </Button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
              <div className="flex flex-wrap gap-2">
                {MANUAL_NEXT_STATUS[selected.status].map((next) => (
                  <Button
                    key={next}
                    type="button"
                    size="sm"
                    variant={next === 'CANCELLED' ? 'outline' : 'default'}
                    onClick={() => handleStatusChange(selected, next)}
                  >
                    Mark {next.replace('_', ' ')}
                  </Button>
                ))}
              </div>
              {selected.status === 'DRAFT' && (
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  onClick={() => setDeleteTarget(selected)}
                >
                  <Trash2 className="size-3.5" />
                  Delete Draft
                </Button>
              )}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete draft invoice?"
        description={`This will permanently remove draft ${deleteTarget?.invoiceNumber ?? ''}.`}
        confirmLabel="Delete"
        loading={deleting}
      />
    </div>
  )
}

function InvoiceFormModal({
  open,
  onClose,
  invoice,
  customers,
  defaultCurrency,
  onSaved,
}: {
  open: boolean
  onClose: () => void
  invoice: Invoice | null
  customers: Customer[]
  defaultCurrency: string
  onSaved: () => void
}) {
  const { toast } = useToast()
  const [customerId, setCustomerId] = useState('')
  const [invoiceNumber, setInvoiceNumber] = useState('')
  const [amount, setAmount] = useState('')
  const [currency, setCurrency] = useState(defaultCurrency)
  const [issueDate, setIssueDate] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [description, setDescription] = useState('')
  const [paymentUrl, setPaymentUrl] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setError(null)
    if (invoice) {
      setCustomerId(invoice.customerId)
      setInvoiceNumber(invoice.invoiceNumber)
      setAmount(invoice.amount)
      setCurrency(invoice.currency)
      setIssueDate(invoice.issueDate)
      setDueDate(invoice.dueDate)
      setDescription(invoice.description ?? '')
      setPaymentUrl(invoice.paymentUrl ?? '')
    } else {
      const today = new Date().toISOString().slice(0, 10)
      setCustomerId(customers[0]?.id ?? '')
      setInvoiceNumber(`INV-${Date.now().toString().slice(-6)}`)
      setAmount('')
      setCurrency(defaultCurrency)
      setIssueDate(today)
      setDueDate(today)
      setDescription('')
      setPaymentUrl('')
    }
  }, [open, invoice, customers, defaultCurrency])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setSaving(true)
    try {
      const payload = {
        customerId,
        invoiceNumber: invoiceNumber.trim(),
        amount: amount.trim(),
        currency: currency.trim().toUpperCase(),
        issueDate,
        dueDate,
        description: description.trim() || null,
        paymentUrl: paymentUrl.trim() || null,
      }
      if (invoice) {
        await updateInvoice(invoice.id, payload)
        toast({ title: 'Invoice updated', variant: 'success' })
      } else {
        await createInvoice(payload)
        toast({ title: 'Invoice created', variant: 'success' })
      }
      onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save invoice.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={invoice ? `Edit ${invoice.invoiceNumber}` : 'Create Invoice'}
      description="All monetary fields are validated and stored with 2-decimal precision."
    >
      {error && (
        <div className="mb-4 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      <form onSubmit={handleSubmit} className="space-y-3.5 text-sm">
        <div>
          <label className="block font-medium">Customer</label>
          <select
            required
            value={customerId}
            onChange={(e) => setCustomerId(e.target.value)}
            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2"
          >
            {customers.length === 0 && <option value="">No customers available</option>}
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block font-medium">Invoice Number</label>
            <input
              required
              value={invoiceNumber}
              onChange={(e) => setInvoiceNumber(e.target.value)}
              className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-medium">Amount ({currency})</label>
            <input
              required
              type="number"
              step="0.01"
              min="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="25000.00"
              className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block font-medium">Issue Date</label>
            <input
              required
              type="date"
              value={issueDate}
              onChange={(e) => setIssueDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-medium">Due Date</label>
            <input
              required
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2"
            />
          </div>
        </div>

        <div>
          <label className="block font-medium">Payment URL (optional)</label>
          <input
            type="url"
            value={paymentUrl}
            onChange={(e) => setPaymentUrl(e.target.value)}
            placeholder="https://pay.example.com/inv-1001"
            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2"
          />
        </div>

        <div>
          <label className="block font-medium">Description (optional)</label>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving || customers.length === 0}>
            {saving ? 'Saving…' : invoice ? 'Save changes' : 'Create invoice'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
