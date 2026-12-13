import { Outlet } from 'react-router-dom'

export function MarketingLayout() {
  return (
    <div className="flex min-h-svh flex-col bg-background text-foreground">
      <header className="border-b border-border">
        <div className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between px-5 sm:px-6">
          <span className="text-base font-semibold tracking-tight">DueFlow</span>
          <span className="hidden text-sm text-muted-foreground sm:inline">
            Get paid without chasing
          </span>
        </div>
      </header>
      <main className="flex flex-1 flex-col">
        <Outlet />
      </main>
      <footer className="border-t border-border">
        <div className="mx-auto w-full max-w-5xl px-5 py-6 text-sm text-muted-foreground sm:px-6">
          DueFlow
        </div>
      </footer>
    </div>
  )
}
