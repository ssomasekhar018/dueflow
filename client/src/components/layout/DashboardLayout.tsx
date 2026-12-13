import { useState, type FormEvent } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Activity,
  Bell,
  Building2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  ReceiptText,
  Search,
  Settings,
  Users,
  X,
} from 'lucide-react'
import { cn } from 'cn'
import { BusinessSetupBanner } from '@/components/ui/state-blocks'
import { useAuth } from '@/contexts/AuthContext'

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Overview', icon: LayoutDashboard },
  { to: '/invoices', label: 'Invoices', icon: FileText },
  { to: '/customers', label: 'Customers', icon: Users },
  { to: '/reminders', label: 'Reminders', icon: Bell },
  { to: '/payments', label: 'Payments', icon: CreditCard },
  { to: '/activity', label: 'Activity', icon: Activity },
  { to: '/settings', label: 'Settings', icon: Settings },
]

const PAGE_TITLES: Record<string, string> = {
  '/dashboard': 'Overview',
  '/invoices': 'Invoices',
  '/customers': 'Customers',
  '/reminders': 'Reminders',
  '/payments': 'Payments',
  '/activity': 'Activity Feed',
  '/settings': 'Business Settings',
}

export function DashboardLayout() {
  const { user, business, businessLoading, signOut } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')

  const pageTitle = PAGE_TITLES[location.pathname] ?? 'DueFlow'

  function handleSearch(event: FormEvent) {
    event.preventDefault()
    const trimmed = searchQuery.trim()
    navigate(trimmed ? `/invoices?search=${encodeURIComponent(trimmed)}` : '/invoices')
  }

  async function handleLogout() {
    await signOut()
    navigate('/login', { replace: true })
  }

  const sidebarContent = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between border-b border-border px-4">
        <Link to="/dashboard" className="flex items-center gap-2.5 overflow-hidden">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <ReceiptText className="size-4" />
          </div>
          {!collapsed && <span className="text-base font-semibold tracking-tight">DueFlow</span>}
        </Link>
        <button
          type="button"
          onClick={() => setCollapsed((prev) => !prev)}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="hidden rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground lg:inline-flex"
        >
          {collapsed ? <ChevronRight className="size-4" /> : <ChevronLeft className="size-4" />}
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation"
          className="rounded-md p-1.5 text-muted-foreground hover:bg-muted lg:hidden"
        >
          <X className="size-4" />
        </button>
      </div>

      {!collapsed && (
        <div className="border-b border-border px-4 py-3">
          <div className="flex items-center gap-2.5 rounded-lg bg-muted/60 px-2.5 py-2">
            <Building2 className="size-4 shrink-0 text-primary" />
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold">
                {business?.businessName ?? 'No business yet'}
              </p>
              <p className="truncate text-[11px] text-muted-foreground">
                {business ? `${business.currency} workspace` : 'Setup required'}
              </p>
            </div>
          </div>
        </div>
      )}

      <nav className="flex-1 space-y-1 p-3" aria-label="Dashboard navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                  collapsed && 'justify-center px-2',
                )
              }
              title={collapsed ? item.label : undefined}
            >
              <Icon className="size-4 shrink-0" />
              {!collapsed && <span>{item.label}</span>}
            </NavLink>
          )
        })}
      </nav>

      <div className="border-t border-border p-3">
        {!collapsed && (
          <div className="mb-2 px-2">
            <p className="truncate text-xs font-medium">{user?.user_metadata?.full_name || user?.email}</p>
            <p className="truncate text-[11px] text-muted-foreground">{user?.email}</p>
          </div>
        )}
        <button
          type="button"
          onClick={handleLogout}
          className={cn(
            'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive',
            collapsed && 'justify-center px-2',
          )}
          title="Sign out"
        >
          <LogOut className="size-4 shrink-0" />
          {!collapsed && <span>Sign out</span>}
        </button>
      </div>
    </div>
  )

  return (
    <div className="flex min-h-svh bg-muted/25 text-foreground">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'hidden shrink-0 border-r border-border bg-card transition-all duration-200 lg:block',
          collapsed ? 'w-16' : 'w-64',
        )}
      >
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 flex bg-black/40 lg:hidden"
          onClick={() => setMobileOpen(false)}
        >
          <aside
            className="h-full w-64 border-r border-border bg-card shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-border bg-card/95 px-4 backdrop-blur-xs sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              className="rounded-lg p-2 text-muted-foreground hover:bg-muted lg:hidden"
            >
              <Menu className="size-5" />
            </button>
            <div>
              <p className="text-[11px] font-medium text-muted-foreground">
                DueFlow / {pageTitle}
              </p>
              <h1 className="text-base font-semibold tracking-tight sm:text-lg">{pageTitle}</h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            <form onSubmit={handleSearch} className="relative hidden sm:block">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search invoices…"
                aria-label="Search invoices"
                className="h-9 w-56 rounded-lg border border-input bg-background pr-3 pl-8 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/20 lg:w-64"
              />
            </form>

            <Link
              to="/activity"
              aria-label="View recent activity"
              className="flex size-9 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <Bell className="size-4" />
            </Link>

            <Link
              to="/settings"
              className="flex items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-medium hover:bg-muted"
            >
              <span className="flex size-6 items-center justify-center rounded-full bg-primary/10 text-primary">
                {(user?.email?.[0] ?? 'U').toUpperCase()}
              </span>
              <span className="hidden max-w-28 truncate md:inline">
                {business?.businessName ?? user?.email}
              </span>
            </Link>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">
          {!businessLoading && !business && location.pathname !== '/settings' && (
            <BusinessSetupBanner />
          )}
          <Outlet />
        </main>
      </div>
    </div>
  )
}
