import type { Config } from '@netlify/functions'
import { getDb } from '../../server/db'
import { runReminders } from '../../server/reminders'

export default async () => {
  const base = (process.env.APP_URL || process.env.URL || '').replace(/\/$/, '')
  const sent = await runReminders(await getDb(), base)
  console.log(`[reminders] sent ${sent}`)
  return new Response('ok')
}

export const config: Config = {
  schedule: '@daily',
}
