import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import request from 'supertest'
import { afterAll, describe, expect, it } from 'vitest'
import { app } from '../app.js'
import { prisma } from '../config/prisma.js'
import { createDueFlowMcpServer } from './server.js'

const toolNames = [
  'create_invoice_batch',
  'list_invoices',
  'get_overdue_summary',
  'update_reminder_sequence',
  'get_invoice_activity',
]

describe('MCP server', () => {
  afterAll(async () => {
    await prisma.$disconnect()
  })

  it('registers the five DueFlow tools', async () => {
    const server = createDueFlowMcpServer({
      id: '00000000-0000-4000-8000-000000000001',
      currency: 'INR',
    })
    const client = new Client({ name: 'dueflow-test', version: '0.1.0' })
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()

    await server.connect(serverTransport)
    await client.connect(clientTransport)
    const listed = await client.listTools()
    expect(listed.tools.map((tool) => tool.name).sort()).toEqual([...toolNames].sort())
    await client.close()
    await server.close()
  })

  it('rejects an MCP request without a bearer token', async () => {
    const response = await request(app).post('/mcp').send({ jsonrpc: '2.0', id: 1, method: 'initialize' })
    expect(response.status).toBe(401)
    expect(response.body).toMatchObject({
      success: false,
      error: { code: 'UNAUTHENTICATED' },
    })
  })

  it('rejects an invalid bearer token', async () => {
    const response = await request(app)
      .post('/mcp')
      .set('Authorization', 'Bearer not-a-real-token')
      .send({ jsonrpc: '2.0', id: 1, method: 'initialize' })
    expect([401, 503]).toContain(response.status)
    expect(response.body.success).toBe(false)
    expect(['INVALID_TOKEN', 'AUTH_NOT_CONFIGURED', 'AUTH_UNAVAILABLE']).toContain(response.body.error.code)
  })

  it('keeps the health endpoint available', async () => {
    const response = await request(app).get('/api/health')
    expect(response.status).toBe(200)
    expect(response.body.success).toBe(true)
    expect(response.body.message).toBe('DueFlow API is running')
  })
})
