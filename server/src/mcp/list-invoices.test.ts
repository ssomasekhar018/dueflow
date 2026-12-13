import { Prisma } from '@prisma/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const BUSINESS_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const BUSINESS_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'

const allRows = Array.from({ length: 55 }, (_, i) => ({
  id: `inv-${i}`,
  businessId: BUSINESS_A,
  customerId: 'cust-1',
  invoiceNumber: `INV-${String(i).padStart(3, '0')}`,
  description: null,
  amount: new Prisma.Decimal('1000.00'),
  amountPaid: new Prisma.Decimal('0.00'),
  currency: 'INR',
  issueDate: new Date('2026-12-01T00:00:00.000Z'),
  dueDate: new Date('2026-12-20T00:00:00.000Z'),
  paymentUrl: null,
  publicToken: null,
  status: i % 2 === 0 ? 'PENDING' : 'DRAFT',
  createdAt: new Date(Date.UTC(2026, 11, 1, 0, 0, 55 - i)),
  updatedAt: new Date('2026-12-01T00:00:00.000Z'),
  customer: {
    id: 'cust-1',
    name: 'ABC Technologies',
    email: 'accounts@abc.test',
    companyName: null,
  },
}))

const prismaMock = vi.hoisted(() => ({
  invoice: {
    updateMany: vi.fn().mockResolvedValue({ count: 0 }),
    count: vi.fn(),
    findMany: vi.fn(),
  },
}))

vi.mock('../config/prisma.js', () => ({
  prisma: prismaMock,
}))

import { listBusinessInvoices } from './tools/list-invoices.js'

function parseResult(result: { content: { type: string; text?: string }[] }) {
  return JSON.parse(result.content[0]?.text ?? '{}') as {
    success: boolean
    data: {
      invoices: { invoiceNumber: string }[]
      pagination: { limit: number; offset: number; total: number }
    }
  }
}

describe('MCP list_invoices offset pagination', () => {
  let dataset = [...allRows]

  beforeEach(() => {
    vi.clearAllMocks()
    dataset = [...allRows]

    prismaMock.invoice.count.mockImplementation(async ({ where }: { where: { businessId: string } }) => {
      return dataset.filter((row) => row.businessId === where.businessId).length
    })

    prismaMock.invoice.findMany.mockImplementation(
      async ({
        where,
        skip = 0,
        take = 20,
      }: {
        where: { businessId: string }
        skip?: number
        take?: number
      }) => {
        return dataset
          .filter((row) => row.businessId === where.businessId)
          .slice(skip, skip + take)
      },
    )
  })

  it('handles offset 0, limit 20', async () => {
    const res = parseResult(await listBusinessInvoices({ id: BUSINESS_A, currency: 'INR' }, { limit: 20, offset: 0 }))
    expect(prismaMock.invoice.findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 0, take: 20 }))
    expect(res.data.invoices).toHaveLength(20)
    expect(res.data.invoices[0]?.invoiceNumber).toBe('INV-000')
    expect(res.data.invoices[19]?.invoiceNumber).toBe('INV-019')
    expect(res.data.pagination).toEqual({ limit: 20, offset: 0, total: 55 })
  })

  it('handles offset 20, limit 20', async () => {
    const res = parseResult(await listBusinessInvoices({ id: BUSINESS_A, currency: 'INR' }, { limit: 20, offset: 20 }))
    expect(prismaMock.invoice.findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 20, take: 20 }))
    expect(res.data.invoices).toHaveLength(20)
    expect(res.data.invoices[0]?.invoiceNumber).toBe('INV-020')
    expect(res.data.invoices[19]?.invoiceNumber).toBe('INV-039')
    expect(res.data.pagination).toEqual({ limit: 20, offset: 20, total: 55 })
  })

  it('handles non-aligned offset 25, limit 20 without shifting', async () => {
    const res = parseResult(await listBusinessInvoices({ id: BUSINESS_A, currency: 'INR' }, { limit: 20, offset: 25 }))
    expect(prismaMock.invoice.findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 25, take: 20 }))
    expect(res.data.invoices).toHaveLength(20)
    expect(res.data.invoices[0]?.invoiceNumber).toBe('INV-025')
    expect(res.data.invoices[19]?.invoiceNumber).toBe('INV-044')
    expect(res.data.pagination).toEqual({ limit: 20, offset: 25, total: 55 })
  })

  it('handles final partially filled page (offset 45, limit 20)', async () => {
    const res = parseResult(await listBusinessInvoices({ id: BUSINESS_A, currency: 'INR' }, { limit: 20, offset: 45 }))
    expect(prismaMock.invoice.findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 45, take: 20 }))
    expect(res.data.invoices).toHaveLength(10)
    expect(res.data.invoices[0]?.invoiceNumber).toBe('INV-045')
    expect(res.data.invoices[9]?.invoiceNumber).toBe('INV-054')
    expect(res.data.pagination).toEqual({ limit: 20, offset: 45, total: 55 })
  })

  it('returns empty results when offset exceeds total or business has no invoices', async () => {
    const beyond = parseResult(await listBusinessInvoices({ id: BUSINESS_A, currency: 'INR' }, { limit: 20, offset: 100 }))
    expect(beyond.data.invoices).toHaveLength(0)
    expect(beyond.data.pagination).toEqual({ limit: 20, offset: 100, total: 55 })

    const emptyBiz = parseResult(await listBusinessInvoices({ id: BUSINESS_B, currency: 'INR' }, { limit: 20, offset: 0 }))
    expect(emptyBiz.data.invoices).toHaveLength(0)
    expect(emptyBiz.data.pagination).toEqual({ limit: 20, offset: 0, total: 0 })
  })

  it('passes status and search filters with business isolation', async () => {
    await listBusinessInvoices(
      { id: BUSINESS_A, currency: 'INR' },
      { limit: 10, offset: 5, status: 'PENDING', search: 'INV-00' },
    )
    expect(prismaMock.invoice.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skip: 5,
        take: 10,
        where: expect.objectContaining({
          businessId: BUSINESS_A,
          AND: expect.arrayContaining([
            { status: 'PENDING' },
            expect.objectContaining({ OR: expect.any(Array) }),
          ]),
        }),
      }),
    )
  })
})
