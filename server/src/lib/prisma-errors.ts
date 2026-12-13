import { Prisma } from '@prisma/client'

export function isKnownRequestError(error: unknown): error is Prisma.PrismaClientKnownRequestError {
  return error instanceof Prisma.PrismaClientKnownRequestError
}

export function uniqueTargets(error: unknown): string[] {
  if (!isKnownRequestError(error) || error.code !== 'P2002') {
    return []
  }

  const target = error.meta?.target
  if (Array.isArray(target)) {
    return target.map(String)
  }
  if (typeof target === 'string') {
    return [target]
  }
  return []
}

export function isUniqueViolation(error: unknown, field: string): boolean {
  return uniqueTargets(error).some((target) => target === field || target.includes(field))
}

export function isForeignKeyViolation(error: unknown): boolean {
  return isKnownRequestError(error) && error.code === 'P2003'
}
