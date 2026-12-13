export function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
}

export function isPastDue(dueDate: Date, now: Date): boolean {
  return startOfUtcDay(dueDate).getTime() < startOfUtcDay(now).getTime()
}

export function dateOnlyToUtc(value: string): Date {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1))
}

export function dateOnlyToString(value: Date): string {
  return value.toISOString().slice(0, 10)
}
