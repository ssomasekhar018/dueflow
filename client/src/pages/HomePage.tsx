import { Link } from 'react-router-dom'
import { ReceiptText } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function HomePage() {
  return (
    <section className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-5 py-16 sm:px-6 sm:py-24">
      <div className="mb-6 flex size-11 items-center justify-center rounded-xl bg-primary text-primary-foreground">
        <ReceiptText aria-hidden="true" className="size-5" />
      </div>
      <p className="text-sm font-medium text-primary">Accounts receivable</p>
      <h1 className="mt-3 max-w-2xl text-4xl font-semibold tracking-tight text-balance sm:text-6xl">
        Get paid without chasing.
      </h1>
      <p className="mt-5 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
        DueFlow helps freelancers and small businesses keep invoices, payment
        reminders, and customer responses in one workspace.
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Button asChild size="lg">
          <Link to="/login">Sign in</Link>
        </Button>
        <Button asChild variant="outline" size="lg">
          <Link to="/signup">Create account</Link>
        </Button>
      </div>
    </section>
  )
}
