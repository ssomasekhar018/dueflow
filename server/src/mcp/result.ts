import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { AppError, isAppError } from '../lib/errors.js'

export type ToolPayload = {
  success: boolean
  message: string
  data?: Record<string, unknown>
  error?: {
    code: string
    details?: unknown
  }
}

export function toolResult(payload: ToolPayload, isError = false): CallToolResult {
  const structuredContent: Record<string, unknown> = {
    success: payload.success,
    message: payload.message,
  }
  if (payload.data) {
    structuredContent.data = payload.data
  }
  if (payload.error) {
    structuredContent.error = payload.error
  }

  return {
    isError,
    content: [{ type: 'text', text: JSON.stringify(structuredContent) }],
    structuredContent,
  }
}

export function toolFailure(error: unknown): CallToolResult {
  if (!isAppError(error)) {
    console.error('MCP tool failed', error instanceof Error ? error.name : 'UnknownError')
  }

  const appError = isAppError(error)
    ? error
    : new AppError(500, 'The request could not be completed.', 'INTERNAL_ERROR')

  return toolResult(
    {
      success: false,
      message: appError.message,
      error: {
        code: appError.code,
        ...(appError.details === undefined ? {} : { details: appError.details }),
      },
    },
    true,
  )
}
