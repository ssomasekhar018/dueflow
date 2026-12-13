import { useCallback, useEffect, useState } from 'react'
import { Activity as ActivityIcon, ShieldCheck } from 'lucide-react'
import { listActivities } from '@/api/activity.api'
import { StatusBadge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/state-blocks'
import { useAuth } from '@/contexts/AuthContext'
import { formatDateTime } from '@/lib/format'
import type { Activity } from '@/types/api'

const ACTIVITY_TYPES = [
  'CUSTOMER_CREATED',
  'INVOICE_CREATED',
  'INVOICE_UPDATED',
  'INVOICE_DISPUTED',
  'REMINDER_CREATED',
  'REMINDER_EDITED',
  'REMINDER_APPROVED',
  'REMINDER_PAUSED',
  'REMINDER_RESUMED',
  'REMINDER_CANCELLED',
  'REMINDER_SENT',
  'REMINDER_FAILED',
  'REMINDER_SKIPPED',
  'PAYMENT_RECORDED',
  'PAYMENT_PROMISED',
  'INVOICE_MARKED_PAID',
]

export function ActivityPage() {
  const { business } = useAuth()
  const [activities, setActivities] = useState<Activity[]>([])
  const [activityType, setActivityType] = useState('')
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!business) return
    setLoading(true)
    setError(null)
    try {
      const res = await listActivities({
        page,
        limit: 20,
        activityType: activityType || undefined,
      })
      setActivities(res.items)
      setTotalPages(Math.max(1, res.pagination.totalPages))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load activity feed.')
    } finally {
      setLoading(false)
    }
  }, [business, page, activityType])

  useEffect(() => {
    void load()
  }, [load])

  if (!business) {
    return (
      <EmptyState
        title="Business profile required"
        description="Set up your business profile in Settings to view workspace activity."
      />
    )
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <select
          value={activityType}
          onChange={(e) => {
            setActivityType(e.target.value)
            setPage(1)
          }}
          aria-label="Filter by activity type"
          className="h-9 rounded-lg border border-input bg-card px-3 text-sm outline-none sm:w-64"
        >
          <option value="">All activity types</option>
          {ACTIVITY_TYPES.map((t) => (
            <option key={t} value={t}>
              {t.replaceAll('_', ' ')}
            </option>
          ))}
        </select>

        <div className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          <ShieldCheck className="size-4 text-emerald-600" />
          Immutable chronological audit log
        </div>
      </div>

      {loading ? (
        <LoadingState label="Loading activity feed…" />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : activities.length === 0 ? (
        <EmptyState
          title="No activity yet"
          description="Actions across customers, invoices, reminders, and payments will appear here."
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <ul className="divide-y divide-border">
            {activities.map((item) => (
              <li key={item.id} className="flex items-start justify-between gap-4 px-5 py-4">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                    <ActivityIcon className="size-4" />
                  </div>
                  <div>
                    <p className="text-sm font-medium">{item.description}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {formatDateTime(item.createdAt)}
                    </p>
                  </div>
                </div>
                <StatusBadge label={item.activityType.replaceAll('_', ' ')} tone="neutral" />
              </li>
            ))}
          </ul>

          <div className="flex items-center justify-between border-t border-border px-5 py-3 text-xs text-muted-foreground">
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
    </div>
  )
}
