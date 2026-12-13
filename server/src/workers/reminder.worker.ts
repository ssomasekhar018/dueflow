import { env, validateProductionEnv } from '../config/env.js'
import { prisma } from '../config/prisma.js'
import { processDueReminders } from '../services/reminder-scheduler.service.js'

validateProductionEnv({ requireResend: false })

let running = false
let timer: NodeJS.Timeout | undefined

async function tick(): Promise<void> {
  if (running) return
  running = true
  try {
    const summary = await processDueReminders()
    if (summary.scanned > 0) {
      console.log(
        JSON.stringify({
          event: 'reminder_worker_tick',
          timestamp: new Date().toISOString(),
          ...summary,
        }),
      )
    }
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'reminder_worker_error',
        timestamp: new Date().toISOString(),
        error: error instanceof Error ? error.name : 'UnknownError',
      }),
    )
  } finally {
    running = false
  }
}

async function shutdown(signal: string): Promise<void> {
  console.log(`Reminder worker received ${signal}; shutting down...`)
  if (timer) clearInterval(timer)
  await prisma.$disconnect()
  process.exit(0)
}

process.on('SIGINT', () => void shutdown('SIGINT'))
process.on('SIGTERM', () => void shutdown('SIGTERM'))

const intervalMs = Math.max(5_000, env.reminderPollIntervalMs)
console.log(`DueFlow reminder worker started (poll interval: ${intervalMs}ms)`)
void tick()
timer = setInterval(() => void tick(), intervalMs)
