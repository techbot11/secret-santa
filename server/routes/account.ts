import { z } from 'zod'
import { consumeLoginToken, createLoginLink, endSession, findUserByEmail, safeNext, sendMagicLink, startSession } from '../auth'
import { route, type Route } from '../context'
import { emailEnabled } from '../email'
import { HttpError } from '../http'
import { emailSchema, nameSchema, parse } from '../validation'

export const accountRoutes: Route[] = [
  route('POST', '/api/auth/request-link', async (ctx) => {
    const { email, next } = parse(z.object({ email: emailSchema, next: z.string().optional() }), await ctx.body())
    const user = await findUserByEmail(ctx.db, email)
    // Same response whether or not the account exists.
    const devLink = user ? await sendMagicLink(ctx, user, safeNext(next) ? next : undefined) : undefined
    return { ok: true, emailEnabled: emailEnabled(), ...(devLink ? { devLink } : {}) }
  }),

  route('POST', '/api/auth/verify', async (ctx) => {
    const { token } = parse(z.object({ token: z.string().min(16).max(200) }), await ctx.body())
    const userId = await consumeLoginToken(ctx.db, token)
    if (!userId) throw new HttpError(400, 'This sign-in link is invalid or has expired. Request a new one below.')
    await startSession(ctx, userId)
    return { ok: true }
  }),

  route('POST', '/api/auth/logout', async (ctx) => {
    await endSession(ctx)
    return { ok: true }
  }),

  route('GET', '/api/me', async (ctx) => {
    const user = await ctx.user()
    if (!user) return { user: null, emailEnabled: emailEnabled() }
    const events = await ctx.db.query<{
      id: string
      name: string
      exchange_date: string
      status: string
      is_organizer: boolean
      is_participant: boolean
      participant_count: number
    }>(
      `select e.id, e.name, e.exchange_date::text as exchange_date, e.status,
              e.organizer_id = $1 as is_organizer, p.id is not null as is_participant,
              (select count(*)::int from participants x where x.event_id = e.id) as participant_count
       from events e left join participants p on p.event_id = e.id and p.user_id = $1
       where e.organizer_id = $1 or p.id is not null
       order by e.exchange_date asc, e.created_at desc`,
      [user.id],
    )
    return {
      user: { id: user.id, name: user.name, email: user.email, verified: Boolean(user.email_verified_at) },
      emailEnabled: emailEnabled(),
      events: events.map((e) => ({
        id: e.id,
        name: e.name,
        exchangeDate: e.exchange_date,
        status: e.status,
        isOrganizer: e.is_organizer,
        isParticipant: e.is_participant,
        participantCount: e.participant_count,
      })),
    }
  }),

  route('PATCH', '/api/me', async (ctx) => {
    const user = await ctx.requireUser()
    const { name } = parse(nameSchema, await ctx.body())
    await ctx.db.query(`update users set name = $2 where id = $1`, [user.id, name])
    return { ok: true }
  }),

  route('POST', '/api/me/personal-link', async (ctx) => {
    const user = await ctx.requireUser()
    return { personalLink: await createLoginLink(ctx.db, ctx.req, user.id, 'personal') }
  }),
]
