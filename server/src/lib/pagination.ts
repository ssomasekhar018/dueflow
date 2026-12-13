export type Pagination = {
  page: number
  limit: number
  total: number
  totalPages: number
}

export function pageSkip(page: number, limit: number): number {
  return (page - 1) * limit
}

export function toPagination(page: number, limit: number, total: number): Pagination {
  return {
    page,
    limit,
    total,
    totalPages: total === 0 ? 0 : Math.ceil(total / limit),
  }
}
