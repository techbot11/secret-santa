import type { Db } from './db'
import type { User } from './auth'
import { HttpError, UUID_RE } from './http'

export interface Ctx {
  req: Request
  url: URL
  params: Record<string, string>
  db: Db
  /** Set-Cookie values to attach to the response (also on errors). */
  cookies: string[]
  body<T = unknown>(): Promise<T>
  user(): Promise<User | null>
  requireUser(): Promise<User>
  setUser(user: User | null): void
}

export type Handler = (ctx: Ctx) => Promise<unknown>
export interface Route {
  method: string
  segments: string[]
  handler: Handler
}

export const route = (method: string, path: string, handler: Handler): Route => ({
  method,
  segments: path.split('/').filter(Boolean),
  handler,
})

/** Return from a handler to choose a non-200 status. */
export class Status {
  constructor(
    public status: number,
    public data: unknown,
  ) {}
}

export interface EventRow {
  id: string
  invite_code: string
  organizer_id: string
  organizer_name: string
  name: string
  description: string
  exchange_date: string
  join_deadline: string
  timezone: string
  currency: string
  budget: number
  budget_min: number | null
  budget_max: number | null
  location: string | null
  rules: string | null
  welcome_message: string | null
  status: 'open' | 'drawn'
  draw_version: number
  drawn_at: string | null
  deadline_passed: boolean
  exchange_passed: boolean
}

export const EVENT_COLUMNS = `id, invite_code, organizer_id, organizer_name, name, description,
  exchange_date::text as exchange_date, join_deadline::text as join_deadline, timezone, currency,
  budget, budget_min, budget_max, location, rules, welcome_message, status, draw_version, drawn_at,
  ((join_deadline + 1)::timestamp at time zone timezone) <= now() as deadline_passed,
  (exchange_date::timestamp at time zone timezone) <= now() as exchange_passed`

export function eventView(e: EventRow, opts: { includeInvite: boolean }) {
  return {
    id: e.id,
    name: e.name,
    description: e.description,
    organizerName: e.organizer_name,
    exchangeDate: e.exchange_date,
    joinDeadline: e.join_deadline,
    timezone: e.timezone,
    currency: e.currency,
    budget: e.budget,
    budgetMin: e.budget_min,
    budgetMax: e.budget_max,
    location: e.location,
    rules: e.rules,
    welcomeMessage: e.welcome_message,
    status: e.status,
    drawnAt: e.drawn_at,
    joinOpen: e.status === 'open' && !e.deadline_passed,
    exchangePassed: e.exchange_passed,
    ...(opts.includeInvite ? { inviteCode: e.invite_code } : {}),
  }
}

export interface Membership {
  event: EventRow
  user: User
  participant: { id: string; display_name: string; avatar: string | null } | null
  isOrganizer: boolean
}

/** Loads the event in ctx.params.id for the signed-in user. Non-members get 404 (no existence leak). */
export async function membership(ctx: Ctx): Promise<Membership> {
  const id = ctx.params.id
  if (!UUID_RE.test(id)) throw new HttpError(404, 'Event not found')
  const user = await ctx.requireUser()
  const [event] = await ctx.db.query<EventRow>(`select ${EVENT_COLUMNS} from events where id = $1`, [id])
  if (!event) throw new HttpError(404, 'Event not found')
  const [participant] = await ctx.db.query<Membership['participant'] & object>(
    `select id, display_name, avatar from participants where event_id = $1 and user_id = $2`,
    [id, user.id],
  )
  const isOrganizer = event.organizer_id === user.id
  if (!participant && !isOrganizer) throw new HttpError(404, 'Event not found')
  return { event, user, participant: participant ?? null, isOrganizer }
}

export function requireOrganizer(m: Membership): void {
  if (!m.isOrganizer) throw new HttpError(403, 'Only the organizer can do that.')
}

export function requireParticipant(m: Membership): asserts m is Membership & { participant: NonNullable<Membership['participant']> } {
  if (!m.participant) throw new HttpError(403, 'Only participants can do that.')
}

export function requireOpen(e: EventRow): void {
  if (e.status !== 'open') throw new HttpError(409, 'The draw has already happened, so this can no longer be changed.')
}

export function assertUuid(value: string, what = 'Not found'): void {
  if (!UUID_RE.test(value)) throw new HttpError(404, what)
}
