import { Prisma } from '@prisma/client'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPublicToken } from '../lib/tokens.js'

const VALID_TOKEN = createPublicToken()

const prismaMock = vi.hoisted(() => ({
  invoice: {
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  paymentPromise: {
    create: vi.fn(),
  },
  dispute: {
    create: vi.fn(),
  },
  activity: {
    create: vi.fn(),
  },
  $transaction: vi.fn(),
}))

prismaMock.$transaction.mockImplementation(async (fn: (tx: typeof prismaMock) => Promise<unknown>) =>
  fn(prismaMock),
)

vi.mock('../config/prisma.js', () => ({
  prisma: prismaMock,
}))

import { app } from '../app.js'

describe('Public Invoice Portal APIs', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    prismaMock.activity.create.mockResolvedValue({ id: 'act-1' })
  })

  it('returns public invoice without sensitive internal IDs and sanitizes unsafe paymentUrl', async () => {
    prismaMock.invoice.findUnique.mockResolvedValueOnce({
      invoiceNumber: 'INV-5001',
      description: 'Consulting retainer',
      amount: new Prisma.Decimal('25000.00'),
      amountPaid: new Prisma.Decimal('10000.00'),
      currency: 'INR',
      issueDate: new Date('2026-12-01T00:00:00.000Z'),
      dueDate: new Date('2026-12-20T00:00:00.000Z'),
      status: 'PARTIALLY_PAID',
      paymentUrl: 'https://pay.example.com/inv-5001',
      business: {
        businessName: 'Alpha Studio',
        email: 'billing@alpha.test',
        phone: '+91 98765 43210',
        address: 'Bengaluru',
        logoUrl: null,
      },
      customer: {
        name: 'ABC Technologies',
        companyName: 'ABC Pvt Ltd',
      },
      paymentPromises: [],
      disputes: [],
    })

    const res = await request(app).get(`/api/public/invoices/${VALID_TOKEN}`)
    expect(res.status).toBe(200)
    expect(res.body.success).toBe(true)
    expect(res.body.data).toMatchObject({
      invoiceNumber: 'INV-5001',
      amount: '25000.00',
      amountPaid: '10000.00',
      remaining: '15000.00',
      status: 'PARTIALLY_PAID',
      paymentUrl: 'https://pay.example.com/inv-5001',
      business: { businessName: 'Alpha Studio' },
      customer: { name: 'ABC Technologies' },
    })

    const raw = JSON.stringify(res.body.data)
    expect(raw).not.toContain('businessId')
    expect(raw).not.toContain('customerId')
    expect(raw).not.toContain('ownerId')
    expect(raw).not.toContain('publicToken')
    expect(res.body.data.id).toBeUndefined()
  })

  it('sanitizes javascript: paymentUrl to null', async () => {
    prismaMock.invoice.findUnique.mockResolvedValueOnce({
      invoiceNumber: 'INV-XSS',
      description: null,
      amount: new Prisma.Decimal('1000.00'),
      amountPaid: new Prisma.Decimal('0.00'),
      currency: 'INR',
      issueDate: new Date('2026-12-01T00:00:00.000Z'),
      dueDate: new Date('2026-12-20T00:00:00.000Z'),
      status: 'PENDING',
      paymentUrl: 'javascript:alert(1)',
      business: { businessName: 'Alpha', email: 'a@b.test', phone: null, address: null, logoUrl: null },
      customer: { name: 'Client', companyName: null },
      paymentPromises: [],
      disputes: [],
    })

    const res = await request(app).get(`/api/public/invoices/${VALID_TOKEN}`)
    expect(res.status).toBe(200)
    expect(res.body.data.paymentUrl).toBeNull()
  })

  it('rejects invalid and missing tokens', async () => {
    const invalid = await request(app).get('/api/public/invoices/invalid-short-token')
    expect(invalid.status).toBe(404)
    expect(invalid.body.error.code).toBe('INVOICE_NOT_FOUND')

    const missing = await request(app).get('/api/public/invoices/')
    expect(missing.status).toBe(404)
  })

  it('creates a payment promise for a future date and records activity', async () => {
    const futureDate = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10)
    prismaMock.invoice.findUnique.mockResolvedValueOnce({
      id: 'inv-1',
      businessId: 'biz-1',
      invoiceNumber: 'INV-5001',
      status: 'PENDING',
    })
    prismaMock.paymentPromise.create.mockResolvedValueOnce({
      promisedDate: new Date(`${futureDate}T00:00:00.000Z`),
      customerNote: 'Paying via NEFT',
      status: 'OPEN',
      createdAt: new Date('2026-12-13T00:00:00.000Z'),
    })

    const res = await request(app)
      .post(`/api/public/invoices/${VALID_TOKEN}/payment-promise`)
      .send({ promisedDate: futureDate, customerNote: 'Paying via NEFT' })

    expect(res.status).toBe(201)
    expect(res.body.data).toMatchObject({
      promisedDate: futureDate,
      customerNote: 'Paying via NEFT',
      status: 'OPEN',
    })
    expect(prismaMock.activity.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          activityType: 'PAYMENT_PROMISED',
          businessId: 'biz-1',
          invoiceId: 'inv-1',
        }),
      }),
    )
  })

  it('rejects past payment promise dates', async () => {
    const res = await request(app)
      .post(`/api/public/invoices/${VALID_TOKEN}/payment-promise`)
      .send({ promisedDate: '2020-01-01' })

    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('INVALID_PROMISE_DATE')
  })

  it('submits a dispute, updates status to DISPUTED, and blocks repeated disputes', async () => {
    prismaMock.invoice.findUnique.mockResolvedValueOnce({
      id: 'inv-1',
      businessId: 'biz-1',
      invoiceNumber: 'INV-5001',
      status: 'PENDING',
      disputes: [],
    })
    prismaMock.dispute.create.mockResolvedValueOnce({
      reason: 'Incorrect amount',
      description: 'Agreed fee was 20000',
      status: 'OPEN',
      createdAt: new Date('2026-12-13T00:00:00.000Z'),
    })
    prismaMock.invoice.update.mockResolvedValueOnce({ id: 'inv-1', status: 'DISPUTED' })

    const res = await request(app)
      .post(`/api/public/invoices/${VALID_TOKEN}/dispute`)
      .send({ reason: 'Incorrect amount', description: 'Agreed fee was 20000' })

    expect(res.status).toBe(201)
    expect(res.body.data.status).toBe('OPEN')
    expect(prismaMock.invoice.update).toHaveBeenCalledWith({
      where: { id: 'inv-1' },
      data: { status: 'DISPUTED' },
    })

    // Repeated dispute
    prismaMock.invoice.findUnique.mockResolvedValueOnce({
      id: 'inv-1',
      businessId: 'biz-1',
      invoiceNumber: 'INV-5001',
      status: 'DISPUTED',
      disputes: [{ id: 'disp-1' }],
    })
    const repeat = await request(app)
      .post(`/api/public/invoices/${VALID_TOKEN}/dispute`)
      .send({ reason: 'Second dispute' })
    expect(repeat.status).toBe(409)
    expect(repeat.body.error.code).toBe('DISPUTE_ALREADY_OPEN')
  })

  it('rejects empty dispute reason', async () => {
    const res = await request(app)
      .post(`/api/public/invoices/${VALID_TOKEN}/dispute`)
      .send({ reason: '' })

    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION_ERROR')
  })

  it('blocks customer actions on PAID and CANCELLED invoices', async () => {
    const futureDate = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10)

    prismaMock.invoice.findUnique.mockResolvedValueOnce({
      id: 'inv-paid',
      businessId: 'biz-1',
      invoiceNumber: 'INV-PAID',
      status: 'PAID',
    })
    const paidPromise = await request(app)
      .post(`/api/public/invoices/${VALID_TOKEN}/payment-promise`)
      .send({ promisedDate: futureDate })
    expect(paidPromise.status).toBe(409)
    expect(paidPromise.body.error.code).toBe('INVOICE_ALREADY_PAID')

    prismaMock.invoice.findUnique.mockResolvedValueOnce({
      id: 'inv-cancelled',
      businessId: 'biz-1',
      invoiceNumber: 'INV-CANCELLED',
      status: 'CANCELLED',
      disputes: [],
    })
    const cancelledDispute = await request(app)
      .post(`/api/public/invoices/${VALID_TOKEN}/dispute`)
      .send({ reason: 'Invalid charge' })
    expect(cancelledDispute.status).toBe(409)
    expect(cancelledDispute.body.error.code).toBe('INVOICE_CANCELLED')
  })
})
