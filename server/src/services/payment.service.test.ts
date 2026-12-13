import { Prisma } from '@prisma/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '../lib/errors.js'

const txMock = vi.hoisted(() => ({
  invoice: {
    findFirst: vi.fn(),
    updateMany: vi.fn(),
  },
  payment: {
    findFirst: vi.fn(),
    create: vi.fn(),
  },
  activity: {
    create: vi.fn(),
  },
}))

vi.mock('../config/prisma.js', () => ({
  prisma: {
    $transaction: vi.fn(async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock)),
  },
}))

import { recordPayment } from './payment.service.js'

const BUSINESS_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const INVOICE_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'

describe('payment.service recordPayment', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    txMock.activity.create.mockResolvedValue({ id: 'act-1' })
  })

  it('records partial payment (10,000 on 25,000) -> PARTIALLY_PAID', async () => {
    txMock.invoice.findFirst.mockResolvedValueOnce({
      id: INVOICE_ID,
      businessId: BUSINESS_ID,
      invoiceNumber: 'INV-1001',
      currency: 'INR',
      amount: new Prisma.Decimal('25000.00'),
      amountPaid: new Prisma.Decimal('0.00'),
      status: 'PENDING',
    })
    txMock.payment.findFirst.mockResolvedValueOnce(null)
    txMock.invoice.updateMany.mockResolvedValueOnce({ count: 1 })
    txMock.payment.create.mockResolvedValueOnce({
      id: 'pay-1',
      invoiceId: INVOICE_ID,
      amount: new Prisma.Decimal('10000.00'),
      paymentMethod: 'UPI',
      transactionReference: 'UTR-1',
      paymentDate: new Date('2026-01-10T00:00:00.000Z'),
      verificationStatus: 'PENDING',
      createdAt: new Date('2026-01-10T00:00:00.000Z'),
      invoice: { invoiceNumber: 'INV-1001', currency: 'INR' },
    })

    const res = await recordPayment(BUSINESS_ID, {
      invoiceId: INVOICE_ID,
      amount: new Prisma.Decimal('10000.00'),
      paymentMethod: 'UPI',
      transactionReference: 'UTR-1',
    })

    expect(res.amount).toBe('10000.00')
    expect(res.verificationStatus).toBe('PENDING')
    expect(res.source).toBe('manual')
    expect(txMock.invoice.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          amountPaid: new Prisma.Decimal('10000.00'),
          status: 'PARTIALLY_PAID',
        },
      }),
    )
  })

  it('records full remaining payment (15,000 on 10,000 paid) -> PAID', async () => {
    txMock.invoice.findFirst.mockResolvedValueOnce({
      id: INVOICE_ID,
      businessId: BUSINESS_ID,
      invoiceNumber: 'INV-1001',
      currency: 'INR',
      amount: new Prisma.Decimal('25000.00'),
      amountPaid: new Prisma.Decimal('10000.00'),
      status: 'PARTIALLY_PAID',
    })
    txMock.payment.findFirst.mockResolvedValueOnce(null)
    txMock.invoice.updateMany.mockResolvedValueOnce({ count: 1 })
    txMock.payment.create.mockResolvedValueOnce({
      id: 'pay-2',
      invoiceId: INVOICE_ID,
      amount: new Prisma.Decimal('15000.00'),
      paymentMethod: 'UPI',
      transactionReference: 'UTR-2',
      paymentDate: new Date('2026-01-11T00:00:00.000Z'),
      verificationStatus: 'PENDING',
      createdAt: new Date('2026-01-11T00:00:00.000Z'),
      invoice: { invoiceNumber: 'INV-1001', currency: 'INR' },
    })

    const res = await recordPayment(BUSINESS_ID, {
      invoiceId: INVOICE_ID,
      amount: new Prisma.Decimal('15000.00'),
      paymentMethod: 'UPI',
      transactionReference: 'UTR-2',
    })

    expect(res.amount).toBe('15000.00')
    expect(txMock.invoice.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          amountPaid: new Prisma.Decimal('25000.00'),
          status: 'PAID',
        },
      }),
    )
  })

  it('rejects duplicate transactionReference before creating payment', async () => {
    txMock.invoice.findFirst.mockResolvedValueOnce({
      id: INVOICE_ID,
      businessId: BUSINESS_ID,
      invoiceNumber: 'INV-1001',
      currency: 'INR',
      amount: new Prisma.Decimal('25000.00'),
      amountPaid: new Prisma.Decimal('10000.00'),
      status: 'PARTIALLY_PAID',
    })
    txMock.payment.findFirst.mockResolvedValueOnce({ id: 'pay-1' })

    await expect(
      recordPayment(BUSINESS_ID, {
        invoiceId: INVOICE_ID,
        amount: new Prisma.Decimal('5000.00'),
        paymentMethod: 'UPI',
        transactionReference: 'UTR-1',
      }),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'DUPLICATE_TRANSACTION_REFERENCE',
    } satisfies Partial<AppError>)

    expect(txMock.payment.create).not.toHaveBeenCalled()
  })

  it('handles concurrent P2002 unique violation on transactionReference', async () => {
    txMock.invoice.findFirst.mockResolvedValueOnce({
      id: INVOICE_ID,
      businessId: BUSINESS_ID,
      invoiceNumber: 'INV-1001',
      currency: 'INR',
      amount: new Prisma.Decimal('25000.00'),
      amountPaid: new Prisma.Decimal('10000.00'),
      status: 'PARTIALLY_PAID',
    })
    txMock.payment.findFirst.mockResolvedValueOnce(null)
    txMock.invoice.updateMany.mockResolvedValueOnce({ count: 1 })
    txMock.payment.create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: '6.19.3',
        meta: { target: ['invoiceId', 'transactionReference'] },
      }),
    )

    await expect(
      recordPayment(BUSINESS_ID, {
        invoiceId: INVOICE_ID,
        amount: new Prisma.Decimal('5000.00'),
        paymentMethod: 'UPI',
        transactionReference: 'UTR-CONCURRENT',
      }),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'DUPLICATE_TRANSACTION_REFERENCE',
    } satisfies Partial<AppError>)
  })

  it('rejects overpayment exceeding remaining balance', async () => {
    txMock.invoice.findFirst.mockResolvedValueOnce({
      id: INVOICE_ID,
      businessId: BUSINESS_ID,
      invoiceNumber: 'INV-1001',
      currency: 'INR',
      amount: new Prisma.Decimal('25000.00'),
      amountPaid: new Prisma.Decimal('10000.00'),
      status: 'PARTIALLY_PAID',
    })
    txMock.payment.findFirst.mockResolvedValueOnce(null)

    await expect(
      recordPayment(BUSINESS_ID, {
        invoiceId: INVOICE_ID,
        amount: new Prisma.Decimal('15000.01'),
        paymentMethod: 'UPI',
        transactionReference: 'UTR-OVER',
      }),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'OVERPAYMENT',
    } satisfies Partial<AppError>)
  })
})
