import type { Db } from './db'
import { sendMail } from './email'

/** Sends "one week to go" and "tomorrow" reminders for drawn events. Idempotent via dedupe keys. */
export async function runReminders(db: Db, baseUrl: string): Promise<number> {
  const rows = await db.query<{
    event_id: string
    name: string
    days_left: number
    user_id: string
    email: string
  }>(
    `select e.id as event_id, e.name, (e.exchange_date - (now() at time zone e.timezone)::date) as days_left,
            u.id as user_id, u.email
     from events e
     join participants p on p.event_id = e.id
     join users u on u.id = p.user_id
     where e.status = 'drawn' and (e.exchange_date - (now() at time zone e.timezone)::date) in (7, 1)`,
  )
  let sent = 0
  for (const r of rows) {
    const status = await sendMail(db, {
      kind: 'reminder',
      userId: r.user_id,
      eventId: r.event_id,
      to: r.email,
      dedupeKey: `reminder:${r.event_id}:${r.days_left}:${r.user_id}`,
      subject: r.days_left === 1 ? `Tomorrow: ${r.name}` : `One week until ${r.name}`,
      heading: r.days_left === 1 ? 'The gift exchange is tomorrow' : 'One week to go',
      paragraphs: [
        r.days_left === 1
          ? `${r.name} is tomorrow. Wrapped and ready? Take one last look at your person’s wishlist.`
          : `${r.name} is a week away — a good time to pick up your gift if you haven’t yet.`,
      ],
      cta: { label: 'See their wishlist', url: `${baseUrl}/e/${r.event_id}/recipient` },
    })
    if (status === 'sent') sent++
  }
  return sent
}
