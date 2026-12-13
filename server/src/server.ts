import { app } from './app.js'
import { env, validateProductionEnv } from './config/env.js'
import { prisma } from './config/prisma.js'

validateProductionEnv()

const server = app.listen(env.port, () => {
  console.log(
    JSON.stringify({
      event: 'api_started',
      port: env.port,
      nodeEnv: env.nodeEnv,
      timestamp: new Date().toISOString(),
    }),
  )
})

async function shutdown(signal: string): Promise<void> {
  console.log(JSON.stringify({ event: 'api_shutdown', signal, timestamp: new Date().toISOString() }))
  server.close(async () => {
    await prisma.$disconnect()
    process.exit(0)
  })
}

process.on('SIGINT', () => void shutdown('SIGINT'))
process.on('SIGTERM', () => void shutdown('SIGTERM'))
