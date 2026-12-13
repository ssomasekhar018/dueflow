import { Prisma } from '@prisma/client'

const MAX_AMOUNT = new Prisma.Decimal('9999999999.99')

export function decimalToString(value: Prisma.Decimal): string {
  return value.toFixed(2)
}

export function parseMoney(value: string | number): Prisma.Decimal {
  const decimal = new Prisma.Decimal(value)
  if (!decimal.isFinite() || decimal.lte(0) || decimal.decimalPlaces() > 2 || decimal.gt(MAX_AMOUNT)) {
    throw new Error('Invalid monetary amount')
  }
  return decimal
}
