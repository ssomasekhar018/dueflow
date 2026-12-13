import { useEffect, useState, type FormEvent } from 'react'
import { createBusiness, updateMyBusiness } from '@/api/business.api'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/contexts/ToastContext'

const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AUD', 'CAD', 'SGD']
const TIMEZONES = [
  'Asia/Kolkata',
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Singapore',
  'Australia/Sydney',
]

export function SettingsPage() {
  const { user, business, businessError, refreshBusiness } = useAuth()
  const { toast } = useToast()

  const [businessName, setBusinessName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [address, setAddress] = useState('')
  const [logoUrl, setLogoUrl] = useState('')
  const [currency, setCurrency] = useState('INR')
  const [timezone, setTimezone] = useState('Asia/Kolkata')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (business) {
      setBusinessName(business.businessName)
      setEmail(business.email)
      setPhone(business.phone ?? '')
      setAddress(business.address ?? '')
      setLogoUrl(business.logoUrl ?? '')
      setCurrency(business.currency)
      setTimezone(business.timezone)
    } else {
      setEmail(user?.email ?? '')
    }
  }, [business, user?.email])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setSaving(true)
    try {
      const payload = {
        businessName: businessName.trim(),
        email: email.trim(),
        phone: phone.trim() || null,
        address: address.trim() || null,
        logoUrl: logoUrl.trim() || null,
        currency,
        timezone,
      }
      if (business) {
        await updateMyBusiness(payload)
        toast({ title: 'Business settings saved', variant: 'success' })
      } else {
        await createBusiness(payload)
        toast({ title: 'Business workspace created', variant: 'success' })
      }
      await refreshBusiness()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save business settings.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="rounded-xl border border-border bg-card p-6">
        <h2 className="text-lg font-semibold">
          {business ? 'Business Profile' : 'Create Your Business Workspace'}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          These details appear on invoices and determine your default workspace currency.
        </p>

        {businessError && (
          <div className="mt-4 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
            {businessError}
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4 text-sm">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="biz-name" className="block font-medium">
                Business Name
              </label>
              <input
                id="biz-name"
                required
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="Acme Design Studio"
                className="mt-1.5 w-full rounded-lg border border-input bg-background px-3 py-2"
              />
            </div>

            <div>
              <label htmlFor="biz-currency" className="block font-medium">
                Default Currency
              </label>
              <select
                id="biz-currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-input bg-background px-3 py-2"
              >
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="biz-email" className="block font-medium">
                Business Email
              </label>
              <input
                id="biz-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-input bg-background px-3 py-2"
              />
            </div>

            <div>
              <label htmlFor="biz-phone" className="block font-medium">
                Phone (optional)
              </label>
              <input
                id="biz-phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="mt-1.5 w-full rounded-lg border border-input bg-background px-3 py-2"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="biz-logo" className="block font-medium">
                Logo URL (optional)
              </label>
              <input
                id="biz-logo"
                type="url"
                value={logoUrl}
                onChange={(e) => setLogoUrl(e.target.value)}
                placeholder="https://example.com/logo.png"
                className="mt-1.5 w-full rounded-lg border border-input bg-background px-3 py-2"
              />
            </div>

            <div>
              <label htmlFor="biz-timezone" className="block font-medium">
                Business Timezone
              </label>
              <select
                id="biz-timezone"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-input bg-background px-3 py-2"
              >
                {TIMEZONES.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="biz-address" className="block font-medium">
              Business Address (optional)
            </label>
            <textarea
              id="biz-address"
              rows={3}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-input bg-background px-3 py-2"
            />
          </div>

          <div className="flex justify-end pt-2">
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving…' : business ? 'Save changes' : 'Create business'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
