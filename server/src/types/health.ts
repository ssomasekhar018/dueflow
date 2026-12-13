export type HealthResponse = {
  success: true
  message: 'DueFlow API is running'
  timestamp: string
}

export type ErrorResponse = {
  success: false
  message: string
}
