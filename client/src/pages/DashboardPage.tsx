import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowUpRight,
  Bell,
  CheckCircle2,
  Clock,
  CreditCard,
  FileText,
  Handshake,
} from 'lucide-react'
import { listActivities } from '@/api/activity.api'
import { listInvoices } from '@/api/invoice.api'
import { listPayments } from '@/api/payment.api'
import { listPaymentPromises } from '@/api/public-invoice.api'
import { listReminders } from '@/api/reminder.api'
import { InvoiceStatusBadge, PaymentStatusBadge, ReminderStatusBadge, StatusBadge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/state-blocks'
import { useAuth } from '@/contexts/AuthContext'
import { decimalRemaining, formatCurrency, formatDate, formatDateTime } from '@/lib/format'
import type { Activity, Invoice, InvoiceStatus, Payment, PaymentPromiseItem, Reminder } from '@/types/api'

const STATUS_LABELS: Record<InvoiceStatus, string> = {
  DRAFT: 'Draft',
  PENDING: 'Pending',
  PARTIALLY_PAID: 'Partially Paid',
  PAID: 'Paid',
  OVERDUE: 'Overdue',
  DISPUTED: 'Disputed',
  CANCELLED: 'Cancelled',
}

export function DashboardPage() {
  const { business } = useAuth()
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [payments, setPayments] = useState<Payment[]>([])
  const [promises, setPromises] = useState<PaymentPromiseItem[]>([])
  const [reminders, setReminders] = useState<Reminder[]>([])
  const [activities, setActivities] = useState<Activity[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!business) return
    setLoading(true)
    setError(null)
    try {
      const [invRes, payRes, promRes, remRes, actRes] = await Promise.all([
        listInvoices({ limit: 100 }),
        listPayments({ limit: 10 }),
        listPaymentPromises({ limit: 10 }),
        listReminders({ limit: 10 }),
        listActivities({ limit: 12 }),
      ])
      setInvoices(invRes.items)
      setPayments(payRes.items)
      setPromises(promRes.items)
      setReminders(remRes.items)
      setActivities(actRes.items)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard metrics.')
    } finally {
      setLoading(false)
    }
  }, [business])

  useEffect(() => {
    void load()
  }, [load])

  const metrics = useMemo(() => {
    let totalOutstanding = 0
    let overdueAmount = 0
    let totalCollected = 0
    let activeCount = 0
    const statusCounts: Record<InvoiceStatus, number> = {
      DRAFT: 0,
      PENDING: 0,
      PARTIALLY_PAID: 0,
      PAID: 0,
      OVERDUE: 0,
      DISPUTED: 0,
      CANCELLED: 0,
    }

    for (const inv of invoices) {
      statusCounts[inv.status] += 1
      const paid = Number(inv.amountPaid) || 0
      totalCollected += paid
      if (['PENDING', 'PARTIALLY_PAID', 'OVERDUE', 'DISPUTED'].includes(inv.status)) {
        const rem = decimalRemaining(inv.amount, inv.amountPaid)
        totalOutstanding += rem
        activeCount += 1
        if (inv.isOverdue || inv.status === 'OVERDUE') {
          overdueAmount += rem
        }
      }
    }

    return { totalOutstanding, overdueAmount, totalCollected, activeCount, statusCounts }
  }, [invoices])

  if (!business) {
    return (
      <EmptyState
        title="No workspace configured"
        description="Set up your business profile in Settings to start tracking invoices, payments, and reminders."
      />
    )
  }

  if (loading) {
    return <LoadingState label="Loading workspace overview…" />
  }

  if (error) {
    return <ErrorState message={error} onRetry={load} />
  }

  const currency = business.currency
  const overdueInvoices = invoices.filter((inv) => inv.isOverdue || inv.status === 'OVERDUE').slice(0, 5)
  const disputedInvoices = invoices.filter((inv) => inv.status === 'DISPUTED').slice(0, 5)
  const openPromises = promises.filter((p) => p.status === 'OPEN')
  const customerInteractions = activities
    .filter((a) => a.activityType === 'PAYMENT_PROMISED' || a.activityType === 'INVOICE_DISPUTED')
    .slice(0, 5)
  const upcomingReminders = reminders
    .filter((rem) => ['SCHEDULED', 'PENDING_APPROVAL', 'DRAFT'].includes(rem.status))
    .slice(0, 5)
  const totalStatusCount = Math.max(1, invoices.length)

  const chartBars = [
    { label: 'Pending', value: metrics.statusCounts.PENDING, color: 'bg-blue-500' },
    { label: 'Partial', value: metrics.statusCounts.PARTIALLY_PAID, color: 'bg-amber-500' },
    { label: 'Overdue', value: metrics.statusCounts.OVERDUE, color: 'bg-destructive' },
    { label: 'Paid', value: metrics.statusCounts.PAID, color: 'bg-emerald-500' },
    { label: 'Draft', value: metrics.statusCounts.DRAFT, color: 'bg-muted-foreground/50' },
  ]
  const maxBar = Math.max(1, ...chartBars.map((b) => b.value))

  return (
    <div className="space-y-6">
      {/* Metric Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <MetricCard
          title="Total Outstanding"
          value={formatCurrency(metrics.totalOutstanding, currency)}
          subtitle={`${metrics.activeCount} active invoices`}
          icon={<Clock className="size-4 text-blue-600" />}
        />
        <MetricCard
          title="Overdue Amount"
          value={formatCurrency(metrics.overdueAmount, currency)}
          subtitle={`${overdueInvoices.length} overdue shown`}
          icon={<AlertTriangle className="size-4 text-destructive" />}
        />
        <MetricCard
          title="Total Collected"
          value={formatCurrency(metrics.totalCollected, currency)}
          subtitle={`${payments.length} recent payments`}
          icon={<CheckCircle2 className="size-4 text-emerald-600" />}
        />
        <MetricCard
          title="Active Invoices"
          value={String(metrics.activeCount)}
          subtitle={`${invoices.length} total invoices`}
          icon={<FileText className="size-4 text-primary" />}
        />
        <MetricCard
          title="Payment Promises"
          value={String(openPromises.length)}
          subtitle={`${promises.length} total recorded`}
          icon={<Handshake className="size-4 text-amber-600" />}
        />
      </div>

      {/* Charts Row */}
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-xl border border-border bg-card p-5 lg:col-span-2">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold">Invoice Pipeline</h2>
              <p className="text-xs text-muted-foreground">Live invoice counts across lifecycle stages</p>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link to="/invoices">
                View all <ArrowUpRight className="size-3.5" />
              </Link>
            </Button>
          </div>
          {invoices.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              Create your first invoice to see pipeline distribution.
            </p>
          ) : (
            <div className="mt-6 flex h-44 items-end gap-4 border-b border-border pb-3">
              {chartBars.map((bar) => (
                <div key={bar.label} className="flex flex-1 flex-col items-center gap-2">
                  <span className="text-xs font-medium">{bar.value}</span>
                  <div className="flex h-28 w-full max-w-12 items-end rounded-md bg-muted/50 p-1">
                    <div
                      className={`w-full rounded-sm transition-all ${bar.color}`}
                      style={{ height: `${Math.max(8, Math.round((bar.value / maxBar) * 100))}%` }}
                    />
                  </div>
                  <span className="text-[11px] text-muted-foreground">{bar.label}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-border bg-card p-5">
          <h2 className="text-base font-semibold">Status Distribution</h2>
          <p className="text-xs text-muted-foreground">Share of all {invoices.length} invoices</p>
          <div className="mt-4 space-y-3">
            {(Object.keys(STATUS_LABELS) as InvoiceStatus[]).map((status) => {
              const count = metrics.statusCounts[status]
              const pct = invoices.length === 0 ? 0 : Math.round((count / totalStatusCount) * 100)
              return (
                <div key={status} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium">{STATUS_LABELS[status]}</span>
                    <span className="text-muted-foreground">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      </div>

      {/* Lists Row */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-border bg-card p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Overdue Invoices</h2>
            <Link to="/invoices?status=OVERDUE" className="text-xs font-medium text-primary hover:underline">
              See all
            </Link>
          </div>
          {overdueInvoices.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No overdue invoices.</p>
          ) : (
            <div className="mt-4 divide-y divide-border">
              {overdueInvoices.map((inv) => (
                <div key={inv.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{inv.invoiceNumber}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {inv.customer.name} · Due {formatDate(inv.dueDate)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold">
                      {formatCurrency(decimalRemaining(inv.amount, inv.amountPaid), inv.currency)}
                    </p>
                    <InvoiceStatusBadge status={inv.status} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-border bg-card p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Upcoming Reminders</h2>
            <Link to="/reminders" className="text-xs font-medium text-primary hover:underline">
              Manage
            </Link>
          </div>
          {upcomingReminders.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No upcoming reminders.</p>
          ) : (
            <div className="mt-4 divide-y divide-border">
              {upcomingReminders.map((rem) => (
                <div key={rem.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      {rem.invoiceNumber} · Stage {rem.stage}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      <Bell className="mr-1 inline size-3" />
                      {formatDateTime(rem.scheduledAt)}
                    </p>
                  </div>
                  <ReminderStatusBadge status={rem.status} />
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-border bg-card p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Recent Payments</h2>
            <Link to="/payments" className="text-xs font-medium text-primary hover:underline">
              View all
            </Link>
          </div>
          {payments.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No payments recorded yet.</p>
          ) : (
            <div className="mt-4 divide-y divide-border">
              {payments.slice(0, 5).map((pay) => (
                <div key={pay.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      <CreditCard className="mr-1.5 inline size-3.5 text-muted-foreground" />
                      {pay.invoiceNumber} · {pay.paymentMethod}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {formatDate(pay.paymentDate)}
                      {pay.transactionReference ? ` · Ref ${pay.transactionReference}` : ''}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold">{formatCurrency(pay.amount, pay.currency)}</p>
                    <PaymentStatusBadge status={pay.verificationStatus} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-border bg-card p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Recent Activity</h2>
            <Link to="/activity" className="text-xs font-medium text-primary hover:underline">
              Full feed
            </Link>
          </div>
          {activities.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No activity recorded yet.</p>
          ) : (
            <div className="mt-4 divide-y divide-border">
              {activities.slice(0, 5).map((act) => (
                <div key={act.id} className="py-3">
                  <p className="text-sm">{act.description}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {act.activityType} · {formatDateTime(act.createdAt)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-border bg-card p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Payment Promises</h2>
            <span className="text-xs text-muted-foreground">{openPromises.length} open</span>
          </div>
          {promises.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No payment promises submitted yet.
            </p>
          ) : (
            <div className="mt-4 divide-y divide-border">
              {promises.slice(0, 5).map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      {p.invoiceNumber} · {p.customerName}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      Promised {formatDate(p.promisedDate)}
                      {p.customerNote ? ` · ${p.customerNote}` : ''}
                    </p>
                  </div>
                  <StatusBadge label={p.status} tone="info" />
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-border bg-card p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Disputed Invoices &amp; Interactions</h2>
            <Link to="/invoices?status=DISPUTED" className="text-xs font-medium text-primary hover:underline">
              View disputes
            </Link>
          </div>
          {disputedInvoices.length === 0 && customerInteractions.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No disputed invoices or portal interactions yet.
            </p>
          ) : (
            <div className="mt-4 divide-y divide-border">
              {disputedInvoices.map((inv) => (
                <div key={inv.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{inv.invoiceNumber}</p>
                    <p className="truncate text-xs text-muted-foreground">{inv.customer.name}</p>
                  </div>
                  <InvoiceStatusBadge status={inv.status} />
                </div>
              ))}
              {customerInteractions.map((act) => (
                <div key={act.id} className="py-3">
                  <p className="text-sm">{act.description}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {formatDateTime(act.createdAt)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}

function MetricCard({
  title,
  value,
  subtitle,
  icon,
}: {
  title: string
  value: string
  subtitle: string
  icon: React.ReactNode
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-muted-foreground">{title}</span>
        {icon}
      </div>
      <p className="mt-2 text-2xl font-semibold tracking-tight">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{subtitle}</p>
    </div>
  )
}
