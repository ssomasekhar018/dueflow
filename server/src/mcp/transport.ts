import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import type { Request, Response } from 'express'
import type { McpBusiness } from './auth.js'
import { createDueFlowMcpServer } from './server.js'

export async function handleMcpRequest(req: Request, res: Response, business: McpBusiness): Promise<void> {
  const server = createDueFlowMcpServer(business)
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  })

  let closed = false
  const close = (): void => {
    if (closed) {
      return
    }
    closed = true
    void transport.close()
    void server.close()
  }

  res.on('close', close)

  try {
    await server.connect(transport)
    await transport.handleRequest(
      req as unknown as Parameters<typeof transport.handleRequest>[0],
      res,
      req.body,
    )
  } catch (error) {
    close()
    throw error
  }
}
