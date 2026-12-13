import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '../lib/errors.js'

const BUSINESS_A = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  ownerId: '11111111-1111-4111-8111-111111111111',
  businessName: 'Alpha Studio',
  email: 'alpha@dueflow.test',
  phone: null,
  address: null,
  logoUrl: null,
  currency: 'INR',
  timezone: 'Asia/Kolkata',
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
}

const FOREIGN_INVOICE_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'

const mocks = vi.hoisted(() => ({
  verifyAccessToken: vi.fn(),
  findBusinessById: vi.fn(),
  findBusinessByOwner: vi.fn(),
  getInvoice: vi.fn(),
}))

vi.mock('../config/supabase.js', () => ({
  verifyAccessToken: mocks.verifyAccessToken,
}))

vi.mock('../services/business.service.js', () => ({
  findBusinessById: mocks.findBusinessById,
  findBusinessByOwner: mocks.findBusinessByOwner,
  createBusiness: vi.fn(),
  getMyBusiness: vi.fn(),
  updateMyBusiness: vi.fn(),
}))

vi.mock('../services/invoice.service.js', () => ({
  getInvoice: mocks.getInvoice,
  createInvoice: vi.fn(),
  listInvoices: vi.fn(),
  updateInvoice: vi.fn(),
  deleteInvoice: vi.fn(),
  updateInvoiceStatus: vi.fn(),
  syncOverdueInvoices: vi.fn(),
}))

import { app } from '../app.js'

const MCP_HEADERS = {
  Accept: 'application/json, text/event-stream',
  'Content-Type': 'application/json',
}

describe('MCP API-key and Supabase JWT authentication', () => {
  const originalKey = process.env.DUEFLOW_MCP_API_KEY
  const originalBiz = process.env.DUEFLOW_MCP_BUSINESS_ID

  beforeEach(() => {
    vi.clearAllMocks()
    process.env.DUEFLOW_MCP_API_KEY = 'dueflow_test_mcp_secret_key_12345'
    process.env.DUEFLOW_MCP_BUSINESS_ID = BUSINESS_A.id

    mocks.verifyAccessToken.mockImplementation(async (token: string) => {
      if (token === 'valid-supabase-jwt') {
        return { userId: BUSINESS_A.ownerId, email: 'alpha@dueflow.test', fullName: 'Owner A' }
      }
      throw new AppError(401, 'Invalid or expired token.', 'INVALID_TOKEN')
    })

    mocks.findBusinessById.mockImplementation(async (id: string) =>
      id === BUSINESS_A.id ? BUSINESS_A : null,
    )
    mocks.findBusinessByOwner.mockImplementation(async (ownerId: string) =>
      ownerId === BUSINESS_A.ownerId ? BUSINESS_A : null,
    )
    mocks.getInvoice.mockImplementation(async (businessId: string, invoiceId: string) => {
      if (businessId === BUSINESS_A.id && invoiceId === FOREIGN_INVOICE_ID) {
        throw new AppError(404, 'Invoice not found', 'INVOICE_NOT_FOUND')
      }
      return null
    })
  })

  afterEach(() => {
    if (originalKey === undefined) delete process.env.DUEFLOW_MCP_API_KEY
    else process.env.DUEFLOW_MCP_API_KEY = originalKey
    if (originalBiz === undefined) delete process.env.DUEFLOW_MCP_BUSINESS_ID
    else process.env.DUEFLOW_MCP_BUSINESS_ID = originalBiz
  })

  it('authenticates POST /mcp with a valid DUEFLOW_MCP_API_KEY and configured business', async () => {
    const res = await request(app)
      .post('/mcp')
      .set(MCP_HEADERS)
      .set('Authorization', 'Bearer dueflow_test_mcp_secret_key_12345')
      .send({ jsonrpc: '2.0', id: 1, method: 'tools/list' })

    expect(res.status).toBe(200)
    expect(mocks.findBusinessById).toHaveBeenCalledWith(BUSINESS_A.id)
    expect(mocks.verifyAccessToken).not.toHaveBeenCalled()
  })

  it('enforces business isolation for API-key authenticated MCP tool calls', async () => {
    const res = await request(app)
      .post('/mcp')
      .set(MCP_HEADERS)
      .set('Authorization', 'Bearer dueflow_test_mcp_secret_key_12345')
      .send({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: {
          name: 'get_invoice_activity',
          arguments: { invoiceId: FOREIGN_INVOICE_ID, limit: 10 },
        },
      })

    expect(res.status).toBe(200)
    expect(mocks.getInvoice).toHaveBeenCalledWith(BUSINESS_A.id, FOREIGN_INVOICE_ID)
    expect(res.text).toContain('INVOICE_NOT_FOUND')
  })

  it('rejects missing or empty bearer token with 401', async () => {
    const missing = await request(app)
      .post('/mcp')
      .set(MCP_HEADERS)
      .send({ jsonrpc: '2.0', id: 1, method: 'tools/list' })
    expect(missing.status).toBe(401)
    expect(missing.body.error.code).toBe('UNAUTHENTICATED')

    const empty = await request(app)
      .post('/mcp')
      .set(MCP_HEADERS)
      .set('Authorization', 'Bearer   ')
      .send({ jsonrpc: '2.0', id: 1, method: 'tools/list' })
    expect(empty.status).toBe(401)
    expect(empty.body.error.code).toBe('UNAUTHENTICATED')
  })

  it('rejects invalid API keys and Supabase keys passed as MCP credentials with 401', async () => {
    const invalid = await request(app)
      .post('/mcp')
      .set(MCP_HEADERS)
      .set('Authorization', 'Bearer wrong-api-key')
      .send({ jsonrpc: '2.0', id: 1, method: 'tools/list' })
    expect(invalid.status).toBe(401)
    expect(invalid.body.error.code).toBe('INVALID_TOKEN')
  })

  it('rejects API-key auth when DUEFLOW_MCP_BUSINESS_ID is missing or business does not exist', async () => {
    delete process.env.DUEFLOW_MCP_BUSINESS_ID
    const missingBiz = await request(app)
      .post('/mcp')
      .set(MCP_HEADERS)
      .set('Authorization', 'Bearer dueflow_test_mcp_secret_key_12345')
      .send({ jsonrpc: '2.0', id: 1, method: 'tools/list' })
    expect(missingBiz.status).toBe(403)
    expect(missingBiz.body.error.code).toBe('BUSINESS_REQUIRED')

    process.env.DUEFLOW_MCP_BUSINESS_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
    const unknownBiz = await request(app)
      .post('/mcp')
      .set(MCP_HEADERS)
      .set('Authorization', 'Bearer dueflow_test_mcp_secret_key_12345')
      .send({ jsonrpc: '2.0', id: 1, method: 'tools/list' })
    expect(unknownBiz.status).toBe(403)
    expect(unknownBiz.body.error.code).toBe('BUSINESS_REQUIRED')
  })

  it('preserves Supabase JWT authentication for MCP and keeps REST APIs on Supabase JWT only', async () => {
    const mcpJwt = await request(app)
      .post('/mcp')
      .set(MCP_HEADERS)
      .set('Authorization', 'Bearer valid-supabase-jwt')
      .send({ jsonrpc: '2.0', id: 1, method: 'tools/list' })
    expect(mcpJwt.status).toBe(200)
    expect(mocks.findBusinessByOwner).toHaveBeenCalledWith(BUSINESS_A.ownerId)

    const restWithMcpKey = await request(app)
      .get('/api/businesses/me')
      .set('Authorization', 'Bearer dueflow_test_mcp_secret_key_12345')
    expect(restWithMcpKey.status).toBe(401)
    expect(restWithMcpKey.body.error.code).toBe('INVALID_TOKEN')
  })
})
