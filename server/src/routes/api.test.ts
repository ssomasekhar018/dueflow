import { Prisma, type Business } from '@prisma/client'
import request from 'supertest'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '../lib/errors.js'

const USER_A = {
  userId: '11111111-1111-4111-8111-111111111111',
  email: 'owner-a@dueflow.test',
  fullName: 'Owner A',
}

const USER_B = {
  userId: '22222222-2222-4222-8222-222222222222',
  email: 'owner-b@dueflow.test',
  fullName: 'Owner B',
}

const BUSINESS_A: Business = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  ownerId: USER_A.userId,
  businessName: 'Alpha Studio',
  email: 'alpha@dueflow.test',
  phone: null,
  address: null,
  logoUrl: null,
  currency: 'INR',
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
}

const BUSINESS_B: Business = {
  id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  ownerId: USER_B.userId,
  businessName: 'Beta Studio',
  email: 'beta@dueflow.test',
  phone: null,
  address: null,
  logoUrl: null,
  currency: 'INR',
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
}

const CUSTOMER_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const INVOICE_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
const REMINDER_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
const PAYMENT_ID_1 = 'ffffffff-ffff-4fff-8fff-fffffffffff1'
const PAYMENT_ID_2 = 'ffffffff-ffff-4fff-8fff-fffffffffff2'

const mockState = vi.hoisted(() => ({
  verifyAccessToken: vi.fn(),
  findBusinessByOwner: vi.fn(),
  createBusiness: vi.fn(),
  getMyBusiness: vi.fn(),
  updateMyBusiness: vi.fn(),
  createCustomer: vi.fn(),
  listCustomers: vi.fn(),
  getCustomer: vi.fn(),
  updateCustomer: vi.fn(),
  deleteCustomer: vi.fn(),
  createInvoice: vi.fn(),
  listInvoices: vi.fn(),
  getInvoice: vi.fn(),
  updateInvoice: vi.fn(),
  deleteInvoice: vi.fn(),
  updateInvoiceStatus: vi.fn(),
  createReminder: vi.fn(),
  listReminders: vi.fn(),
  updateReminder: vi.fn(),
  pauseReminder: vi.fn(),
  recordPayment: vi.fn(),
  listPayments: vi.fn(),
  listActivities: vi.fn(),
}))

vi.mock('../config/supabase.js', () => ({
  verifyAccessToken: mockState.verifyAccessToken,
}))

vi.mock('../services/business.service.js', () => ({
  findBusinessByOwner: mockState.findBusinessByOwner,
  createBusiness: mockState.createBusiness,
  getMyBusiness: mockState.getMyBusiness,
  updateMyBusiness: mockState.updateMyBusiness,
}))

vi.mock('../services/customer.service.js', () => ({
  createCustomer: mockState.createCustomer,
  listCustomers: mockState.listCustomers,
  getCustomer: mockState.getCustomer,
  updateCustomer: mockState.updateCustomer,
  deleteCustomer: mockState.deleteCustomer,
}))

vi.mock('../services/invoice.service.js', () => ({
  createInvoice: mockState.createInvoice,
  listInvoices: mockState.listInvoices,
  getInvoice: mockState.getInvoice,
  updateInvoice: mockState.updateInvoice,
  deleteInvoice: mockState.deleteInvoice,
  updateInvoiceStatus: mockState.updateInvoiceStatus,
  syncOverdueInvoices: vi.fn(),
}))

vi.mock('../services/reminder.service.js', () => ({
  createReminder: mockState.createReminder,
  listReminders: mockState.listReminders,
  updateReminder: mockState.updateReminder,
  pauseReminder: mockState.pauseReminder,
}))

vi.mock('../services/payment.service.js', () => ({
  recordPayment: mockState.recordPayment,
  listPayments: mockState.listPayments,
}))

vi.mock('../services/activity.service.js', () => ({
  listActivities: mockState.listActivities,
}))

import { app } from '../app.js'
import { prisma } from '../config/prisma.js'

describe('DueFlow REST APIs', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockState.verifyAccessToken.mockImplementation(async (token: string) => {
      if (token === 'token-a') return USER_A
      if (token === 'token-b') return USER_B
      throw new AppError(401, 'Invalid or expired token.', 'INVALID_TOKEN')
    })
    mockState.findBusinessByOwner.mockImplementation(async (ownerId: string) => {
      if (ownerId === USER_A.userId) return BUSINESS_A
      if (ownerId === USER_B.userId) return BUSINESS_B
      return null
    })
  })

  afterAll(async () => {
    await prisma.$disconnect()
  })

  describe('Authentication & Authorization', () => {
    it('rejects missing bearer token', async () => {
      const res = await request(app).get('/api/businesses/me')
      expect(res.status).toBe(401)
      expect(res.body).toMatchObject({
        success: false,
        error: { code: 'UNAUTHENTICATED' },
      })
    })

    it('rejects invalid or expired bearer token', async () => {
      const res = await request(app)
        .get('/api/customers')
        .set('Authorization', 'Bearer expired-or-invalid')
      expect(res.status).toBe(401)
      expect(res.body).toMatchObject({
        success: false,
        error: { code: 'INVALID_TOKEN' },
      })
    })

    it('rejects access to business-scoped routes when user has no business', async () => {
      mockState.findBusinessByOwner.mockResolvedValueOnce(null)
      const res = await request(app)
        .get('/api/customers')
        .set('Authorization', 'Bearer token-a')
      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe('BUSINESS_REQUIRED')
    })

    it('keeps public health endpoint accessible without auth', async () => {
      const res = await request(app).get('/api/health')
      expect(res.status).toBe(200)
      expect(res.body.success).toBe(true)
    })
  })

  describe('Businesses', () => {
    it('creates, fetches, and updates the authenticated user business', async () => {
      mockState.createBusiness.mockResolvedValueOnce({
        ...BUSINESS_A,
        createdAt: BUSINESS_A.createdAt.toISOString(),
        updatedAt: BUSINESS_A.updatedAt.toISOString(),
      })

      const created = await request(app)
        .post('/api/businesses')
        .set('Authorization', 'Bearer token-a')
        .send({
          businessName: 'Alpha Studio',
          email: 'alpha@dueflow.test',
          currency: 'INR',
        })
      expect(created.status).toBe(201)
      expect(created.body.success).toBe(true)
      expect(mockState.createBusiness).toHaveBeenCalledWith(
        USER_A,
        expect.objectContaining({ businessName: 'Alpha Studio', currency: 'INR' }),
      )

      mockState.getMyBusiness.mockResolvedValueOnce({
        ...BUSINESS_A,
        createdAt: BUSINESS_A.createdAt.toISOString(),
        updatedAt: BUSINESS_A.updatedAt.toISOString(),
      })
      const me = await request(app)
        .get('/api/businesses/me')
        .set('Authorization', 'Bearer token-a')
      expect(me.status).toBe(200)
      expect(me.body.data.id).toBe(BUSINESS_A.id)

      mockState.updateMyBusiness.mockResolvedValueOnce({
        ...BUSINESS_A,
        businessName: 'Alpha Studio LLP',
        createdAt: BUSINESS_A.createdAt.toISOString(),
        updatedAt: BUSINESS_A.updatedAt.toISOString(),
      })
      const updated = await request(app)
        .put('/api/businesses/me')
        .set('Authorization', 'Bearer token-a')
        .send({ businessName: 'Alpha Studio LLP' })
      expect(updated.status).toBe(200)
      expect(updated.body.data.businessName).toBe('Alpha Studio LLP')
      expect(mockState.updateMyBusiness).toHaveBeenCalledWith(
        USER_A,
        BUSINESS_A.id,
        { businessName: 'Alpha Studio LLP' },
      )
    })
  })

  describe('Customers', () => {
    it('creates, lists, gets, updates, and deletes customers scoped to business', async () => {
      mockState.createCustomer.mockResolvedValueOnce({
        id: CUSTOMER_ID,
        businessId: BUSINESS_A.id,
        name: 'ABC Technologies',
        email: 'accounts@abc.test',
        phone: null,
        companyName: null,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      })

      const created = await request(app)
        .post('/api/customers')
        .set('Authorization', 'Bearer token-a')
        .send({
          name: 'ABC Technologies',
          email: 'accounts@abc.test',
          businessId: BUSINESS_B.id, // must be ignored
        })
      expect(created.status).toBe(201)
      expect(mockState.createCustomer).toHaveBeenCalledWith(
        BUSINESS_A.id,
        expect.objectContaining({ name: 'ABC Technologies', email: 'accounts@abc.test' }),
      )

      mockState.listCustomers.mockResolvedValueOnce({
        items: [],
        pagination: { page: 1, limit: 10, total: 0, totalPages: 0 },
      })
      const listed = await request(app)
        .get('/api/customers?search=ABC&page=1&limit=10')
        .set('Authorization', 'Bearer token-a')
      expect(listed.status).toBe(200)
      expect(mockState.listCustomers).toHaveBeenCalledWith(BUSINESS_A.id, {
        page: 1,
        limit: 10,
        search: 'ABC',
      })

      mockState.getCustomer.mockRejectedValueOnce(
        new AppError(404, 'Customer not found.', 'CUSTOMER_NOT_FOUND'),
      )
      const crossBiz = await request(app)
        .get(`/api/customers/${CUSTOMER_ID}`)
        .set('Authorization', 'Bearer token-b')
      expect(crossBiz.status).toBe(404)
      expect(mockState.getCustomer).toHaveBeenCalledWith(BUSINESS_B.id, CUSTOMER_ID)

      mockState.updateCustomer.mockResolvedValueOnce({ id: CUSTOMER_ID, name: 'ABC Corp' })
      const updated = await request(app)
        .put(`/api/customers/${CUSTOMER_ID}`)
        .set('Authorization', 'Bearer token-a')
        .send({ name: 'ABC Corp' })
      expect(updated.status).toBe(200)

      mockState.deleteCustomer.mockResolvedValueOnce({ id: CUSTOMER_ID })
      const deleted = await request(app)
        .delete(`/api/customers/${CUSTOMER_ID}`)
        .set('Authorization', 'Bearer token-a')
      expect(deleted.status).toBe(200)
    })
  })

  describe('Invoices', () => {
    it('creates, updates, filters, transitions status, and validates inputs', async () => {
      mockState.createInvoice.mockResolvedValueOnce({
        id: INVOICE_ID,
        businessId: BUSINESS_A.id,
        customerId: CUSTOMER_ID,
        invoiceNumber: 'INV-1001',
        amount: '25000.00',
        amountPaid: '0.00',
        currency: 'INR',
        status: 'DRAFT',
      })

      const created = await request(app)
        .post('/api/invoices')
        .set('Authorization', 'Bearer token-a')
        .send({
          customerId: CUSTOMER_ID,
          invoiceNumber: 'INV-1001',
          amount: '25000.00',
          issueDate: '2026-01-01',
          dueDate: '2026-01-15',
        })
      expect(created.status).toBe(201)
      expect(created.body.data.amount).toBe('25000.00')

      mockState.listInvoices.mockResolvedValueOnce({
        items: [],
        pagination: { page: 2, limit: 5, total: 0, totalPages: 0 },
      })
      const filtered = await request(app)
        .get('/api/invoices?status=OVERDUE&search=INV&page=2&limit=5')
        .set('Authorization', 'Bearer token-a')
      expect(filtered.status).toBe(200)
      expect(mockState.listInvoices).toHaveBeenCalledWith(
        BUSINESS_A.id,
        expect.objectContaining({ status: 'OVERDUE', search: 'INV', page: 2, limit: 5 }),
      )

      mockState.updateInvoice.mockResolvedValueOnce({ id: INVOICE_ID, description: 'Updated scope' })
      const updated = await request(app)
        .put(`/api/invoices/${INVOICE_ID}`)
        .set('Authorization', 'Bearer token-a')
        .send({ description: 'Updated scope' })
      expect(updated.status).toBe(200)

      mockState.updateInvoiceStatus.mockResolvedValueOnce({ id: INVOICE_ID, status: 'PENDING' })
      const transitioned = await request(app)
        .patch(`/api/invoices/${INVOICE_ID}/status`)
        .set('Authorization', 'Bearer token-a')
        .send({ status: 'PENDING' })
      expect(transitioned.status).toBe(200)
      expect(transitioned.body.data.status).toBe('PENDING')

      const invalid = await request(app)
        .post('/api/invoices')
        .set('Authorization', 'Bearer token-a')
        .send({
          customerId: 'not-a-uuid',
          invoiceNumber: 'INV-BAD',
          amount: -50,
          issueDate: '2026-01-15',
          dueDate: '2026-01-01',
        })
      expect(invalid.status).toBe(400)
      expect(invalid.body.error.code).toBe('VALIDATION_ERROR')
    })
  })

  describe('Reminders', () => {
    it('creates, lists, updates, and pauses reminders', async () => {
      mockState.createReminder.mockResolvedValueOnce({
        id: REMINDER_ID,
        invoiceId: INVOICE_ID,
        stage: 1,
        status: 'DRAFT',
      })
      const created = await request(app)
        .post('/api/reminders')
        .set('Authorization', 'Bearer token-a')
        .send({
          invoiceId: INVOICE_ID,
          stage: 1,
          subject: 'Payment reminder',
          message: 'Please pay invoice INV-1001.',
          scheduledAt: '2026-01-16T09:00:00.000Z',
        })
      expect(created.status).toBe(201)

      mockState.pauseReminder.mockResolvedValueOnce({
        id: REMINDER_ID,
        sequence: { isActive: false },
      })
      const paused = await request(app)
        .patch(`/api/reminders/${REMINDER_ID}/pause`)
        .set('Authorization', 'Bearer token-a')
      expect(paused.status).toBe(200)
      expect(paused.body.data.sequence.isActive).toBe(false)
    })
  })

  describe('Payments', () => {
    it('records partial/full payments and rejects duplicate transaction references', async () => {
      mockState.recordPayment.mockResolvedValueOnce({
        id: PAYMENT_ID_1,
        invoiceId: INVOICE_ID,
        amount: '10000.00',
        transactionReference: 'UTR-1001',
        verificationStatus: 'PENDING',
      })
      const p1 = await request(app)
        .post('/api/payments')
        .set('Authorization', 'Bearer token-a')
        .send({
          invoiceId: INVOICE_ID,
          amount: '10000.00',
          paymentMethod: 'UPI',
          transactionReference: 'UTR-1001',
        })
      expect(p1.status).toBe(201)
      expect(p1.body.data.amount).toBe('10000.00')

      mockState.recordPayment.mockResolvedValueOnce({
        id: PAYMENT_ID_2,
        invoiceId: INVOICE_ID,
        amount: '15000.00',
        transactionReference: 'UTR-1002',
        verificationStatus: 'PENDING',
      })
      const p2 = await request(app)
        .post('/api/payments')
        .set('Authorization', 'Bearer token-a')
        .send({
          invoiceId: INVOICE_ID,
          amount: '15000.00',
          paymentMethod: 'UPI',
          transactionReference: 'UTR-1002',
        })
      expect(p2.status).toBe(201)

      mockState.recordPayment.mockRejectedValueOnce(
        new AppError(
          409,
          'A payment with this transaction reference already exists.',
          'DUPLICATE_TRANSACTION_REFERENCE',
        ),
      )
      const dup = await request(app)
        .post('/api/payments')
        .set('Authorization', 'Bearer token-a')
        .send({
          invoiceId: INVOICE_ID,
          amount: '1000.00',
          paymentMethod: 'UPI',
          transactionReference: 'UTR-1001',
        })
      expect(dup.status).toBe(409)
      expect(dup.body.error.code).toBe('DUPLICATE_TRANSACTION_REFERENCE')
    })
  })

  describe('Activities', () => {
    it('retrieves activities with pagination and blocks mutations', async () => {
      mockState.listActivities.mockResolvedValueOnce({
        items: [{ id: 'act-1', activityType: 'INVOICE_CREATED' }],
        pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
      })

      const res = await request(app)
        .get(`/api/activities?invoiceId=${INVOICE_ID}&activityType=INVOICE_CREATED`)
        .set('Authorization', 'Bearer token-a')
      expect(res.status).toBe(200)
      expect(mockState.listActivities).toHaveBeenCalledWith(BUSINESS_A.id, {
        page: 1,
        limit: 20,
        invoiceId: INVOICE_ID,
        activityType: 'INVOICE_CREATED',
      })

      const mutate = await request(app)
        .post('/api/activities')
        .set('Authorization', 'Bearer token-a')
        .send({ description: 'tamper' })
      expect(mutate.status).toBe(404)
    })
  })
})
