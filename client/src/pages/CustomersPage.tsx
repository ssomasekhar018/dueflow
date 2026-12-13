import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Plus, Search, Trash2 } from 'lucide-react'
import {
  createCustomer,
  deleteCustomer,
  listCustomers,
  updateCustomer,
} from '@/api/customer.api'
import { listInvoices } from '@/api/invoice.api'
import { InvoiceStatusBadge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ConfirmDialog, Modal } from '@/components/ui/dialog'
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/state-blocks'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/contexts/ToastContext'
import { formatCurrency, formatDate } from '@/lib/format'
import type { Customer, Invoice } from '@/types/api'

export function CustomersPage() {
  const { business } = useAuth()
  const { toast } = useToast()

  const [customers, setCustomers] = useState<Customer[]>([])
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Customer | null>(null)
  const [selected, setSelected] = useState<Customer | null>(null)
  const [customerInvoices, setCustomerInvoices] = useState<Invoice[]>([])
  const [invoicesLoading, setInvoicesLoading] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Customer | null>(null)
  const [deleting, setDeleting] = useState(false)

  const load = useCallback(async () => {
    if (!business) return
    setLoading(true)
    setError(null)
    try {
      const res = await listCustomers({
        page,
        limit: 15,
        search: search.trim() || undefined,
      })
      setCustomers(res.items)
      setTotalPages(Math.max(1, res.pagination.totalPages))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load customers.')
    } finally {
      setLoading(false)
    }
  }, [business, page, search])

  useEffect(() => {
    void load()
  }, [load])

  async function openDetails(customer: Customer) {
    setSelected(customer)
    setInvoicesLoading(true)
    try {
      const res = await listInvoices({ customerId: customer.id, limit: 20 })
      setCustomerInvoices(res.items)
    } catch {
      setCustomerInvoices([])
    } finally {
      setInvoicesLoading(false)
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await deleteCustomer(deleteTarget.id)
      toast({ title: `${deleteTarget.name} deleted`, variant: 'success' })
      setDeleteTarget(null)
      setSelected(null)
      void load()
    } catch (err) {
      toast({
        title: 'Unable to delete customer',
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
        description="Set up your business profile in Settings before adding customers."
      />
    )
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
            placeholder="Search name, email, company…"
            className="h-9 w-full rounded-lg border border-input bg-card pr-3 pl-8 text-sm outline-none focus:border-ring"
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
          Add Customer
        </Button>
      </div>

      {loading ? (
        <LoadingState label="Loading customers…" />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : customers.length === 0 ? (
        <EmptyState
          title="No customers yet"
          description="Add your first customer to start issuing invoices."
          actionLabel="Add customer"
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
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Company</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {customers.map((c) => (
                  <tr key={c.id} className="hover:bg-muted/25">
                    <td className="px-4 py-3 font-medium">
                      <button
                        type="button"
                        onClick={() => void openDetails(c)}
                        className="text-primary hover:underline"
                      >
                        {c.name}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{c.companyName ?? '—'}</td>
                    <td className="px-4 py-3">{c.email ?? '—'}</td>
                    <td className="px-4 py-3 text-muted-foreground">{c.phone ?? '—'}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-1.5">
                        <Button type="button" variant="ghost" size="xs" onClick={() => void openDetails(c)}>
                          View
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() => {
                            setEditing(c)
                            setFormOpen(true)
                          }}
                        >
                          Edit
                        </Button>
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

      <CustomerFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        customer={editing}
        onSaved={() => {
          setFormOpen(false)
          void load()
        }}
      />

      <Modal
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={selected?.name ?? ''}
        description={selected?.companyName ?? selected?.email ?? undefined}
      >
        {selected && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-3 rounded-lg bg-muted/40 p-3.5">
              <div>
                <p className="text-xs text-muted-foreground">Email</p>
                <p>{selected.email ?? '—'}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Phone</p>
                <p>{selected.phone ?? '—'}</p>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                Associated Invoices
              </h3>
              {invoicesLoading ? (
                <p className="py-4 text-xs text-muted-foreground">Loading invoices…</p>
              ) : customerInvoices.length === 0 ? (
                <p className="py-4 text-xs text-muted-foreground">No invoices for this customer.</p>
              ) : (
                <div className="mt-2 divide-y divide-border rounded-lg border border-border">
                  {customerInvoices.map((inv) => (
                    <div key={inv.id} className="flex items-center justify-between px-3 py-2.5">
                      <div>
                        <p className="font-medium">{inv.invoiceNumber}</p>
                        <p className="text-xs text-muted-foreground">Due {formatDate(inv.dueDate)}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-medium">{formatCurrency(inv.amount, inv.currency)}</p>
                        <InvoiceStatusBadge status={inv.status} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end border-t border-border pt-3">
              <Button type="button" variant="destructive" size="sm" onClick={() => setDeleteTarget(selected)}>
                <Trash2 className="size-3.5" />
                Delete Customer
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete customer?"
        description="Customers with existing invoices cannot be deleted to preserve financial history."
        confirmLabel="Delete"
        loading={deleting}
      />
    </div>
  )
}

function CustomerFormModal({
  open,
  onClose,
  customer,
  onSaved,
}: {
  open: boolean
  onClose: () => void
  customer: Customer | null
  onSaved: () => void
}) {
  const { toast } = useToast()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [companyName, setCompanyName] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setError(null)
    setName(customer?.name ?? '')
    setEmail(customer?.email ?? '')
    setPhone(customer?.phone ?? '')
    setCompanyName(customer?.companyName ?? '')
  }, [open, customer])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setSaving(true)
    try {
      const payload = {
        name: name.trim(),
        email: email.trim() || null,
        phone: phone.trim() || null,
        companyName: companyName.trim() || null,
      }
      if (customer) {
        await updateCustomer(customer.id, payload)
        toast({ title: 'Customer updated', variant: 'success' })
      } else {
        await createCustomer(payload)
        toast({ title: 'Customer added', variant: 'success' })
      }
      onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save customer.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={customer ? 'Edit Customer' : 'Add Customer'}>
      {error && (
        <div className="mb-4 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      <form onSubmit={handleSubmit} className="space-y-3.5 text-sm">
        <div>
          <label className="block font-medium">Name</label>
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2"
          />
        </div>
        <div>
          <label className="block font-medium">Company Name (optional)</label>
          <input
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2"
          />
        </div>
        <div>
          <label className="block font-medium">Email (optional)</label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2"
          />
        </div>
        <div>
          <label className="block font-medium">Phone (optional)</label>
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2"
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? 'Saving…' : customer ? 'Save changes' : 'Add customer'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
