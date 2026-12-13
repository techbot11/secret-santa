import { resolveActor } from '../auth'
import { randomCode } from '../crypto'
import { isUniqueViolation } from '../db'
import {
  assertUuid,
  EVENT_COLUMNS,
  eventView,
  membership,
  requireOpen,
  requireOrganizer,
  requireParticipant,
  route,
  Status,
  type EventRow,
  type Route,
} from '../context'
import { sendMail } from '../email'
import { appUrl, HttpError, isValidTimeZone, todayIn } from '../http'
import {
  announcementSchema,
  checkEventRules,
  createEventSchema,
  exclusionSchema,
  joinSchema,
  parse,
  updateEventSchema,
} from '../validation'

const formatDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

function assertJoinable(event: EventRow): void {
  if (event.status !== 'open') {
    throw new HttpError(409, 'The Secret Santa draw has already happened, so this event is closed to new participants.', { code: 'CLOSED' })
  }
  if (event.deadline_passed) {
    throw new HttpError(409, `Joining closed on ${formatDate(event.join_deadline)}. Ask the organizer if they can still add you.`, {
      code: 'CLOSED',
    })
  }
}

const UPDATABLE: Record<string, string> = {
  name: 'name',
  description: 'description',
  organizerName: 'organizer_name',
  exchangeDate: 'exchange_date',
  joinDeadline: 'join_deadline',
  currency: 'currency',
  budget: 'budget',
  budgetMin: 'budget_min',
  budgetMax: 'budget_max',
  location: 'location',
  rules: 'rules',
  welcomeMessage: 'welcome_message',
}
const LOCKED_AFTER_DRAW = ['name', 'organizerName', 'joinDeadline', 'currency', 'budget', 'budgetMin', 'budgetMax']

export const eventRoutes: Route[] = [
  route('POST', '/api/events', async (ctx) => {
    const input = parse(createEventSchema, await ctx.body())
    const timezone = input.timezone && isValidTimeZone(input.timezone) ? input.timezone : 'UTC'
    checkEventRules(input, todayIn(timezone), { checkPast: true })
    const { user, personalLink } = await resolveActor(ctx, { name: input.organizerName, email: input.email, next: '/new' })

    const event = await ctx.db.tx(async (tx) => {
      const [row] = await tx.query<{ id: string; invite_code: string }>(
        `insert into events (invite_code, organizer_id, organizer_name, name, description, exchange_date, join_deadline,
           timezone, currency, budget, budget_min, budget_max, location, rules, welcome_message)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
         returning id, invite_code`,
        [
          randomCode(10),
          user.id,
          input.organizerName,
          input.name,
          input.description,
          input.exchangeDate,
          input.joinDeadline,
          timezone,
          input.currency,
          input.budget,
          input.budgetMin,
          input.budgetMax,
          input.location,
          input.rules,
          input.welcomeMessage,
        ],
      )
      if (input.takingPart) {
        await tx.query(`insert into participants (event_id, user_id, display_name) values ($1, $2, $3)`, [
          row.id,
          user.id,
          input.organizerName,
        ])
      }
      return row
    })

    const base = appUrl(ctx.req)
    await sendMail(ctx.db, {
      kind: 'event_created',
      userId: user.id,
      eventId: event.id,
      to: user.email,
      subject: `Your Secret Santa “${input.name}” is ready to share`,
      heading: `${input.name} is ready`,
      paragraphs: [
        `Share this invitation link with everyone taking part: ${base}/join/${event.invite_code}`,
        'When everyone has joined, open your event and start the draw. Nobody — not even you — will see who got whom.',
      ],
      cta: { label: 'Open your event', url: personalLink ? `${personalLink}&next=${encodeURIComponent(`/e/${event.id}`)}` : `${base}/e/${event.id}` },
    })

    return new Status(201, { event: { id: event.id, inviteCode: event.invite_code }, personalLink })
  }),

  route('GET', '/api/invite/:code', async (ctx) => {
    const code = ctx.params.code
    if (code.length > 40) throw new HttpError(404, 'This invitation link isn’t valid.')
    const [event] = await ctx.db.query<EventRow>(`select ${EVENT_COLUMNS} from events where invite_code = $1`, [code])
    if (!event) throw new HttpError(404, 'This invitation link isn’t valid. Check with your organizer for the right link.')
    const [{ n }] = await ctx.db.query<{ n: number }>(`select count(*)::int as n from participants where event_id = $1`, [event.id])
    const user = await ctx.user()
    let isParticipant = false
    if (user) {
      const rows = await ctx.db.query(`select 1 from participants where event_id = $1 and user_id = $2`, [event.id, user.id])
      isParticipant = rows.length > 0
    }
    return {
      event: eventView(event, { includeInvite: false }),
      participantCount: n,
      viewer: {
        signedIn: Boolean(user),
        name: user?.name ?? null,
        isParticipant,
        isOrganizer: user?.id === event.organizer_id,
      },
    }
  }),

  route('POST', '/api/invite/:code/join', async (ctx) => {
    const input = parse(joinSchema, await ctx.body())
    const code = ctx.params.code
    const [event] = await ctx.db.query<EventRow>(`select ${EVENT_COLUMNS} from events where invite_code = $1`, [code])
    if (!event) throw new HttpError(404, 'This invitation link isn’t valid.')
    assertJoinable(event)
    const { user, personalLink } = await resolveActor(ctx, { name: input.name, email: input.email, next: `/join/${code}` })

    try {
      await ctx.db.tx(async (tx) => {
        // Lock the event so a concurrent draw can't miss this participant.
        const [locked] = await tx.query<EventRow>(`select ${EVENT_COLUMNS} from events where id = $1 for update`, [event.id])
        assertJoinable(locked)
        const existing = await tx.query(`select 1 from participants where event_id = $1 and user_id = $2`, [event.id, user.id])
        if (existing.length) throw new HttpError(409, 'You’re already part of this event.', { code: 'ALREADY_JOINED', eventId: event.id })
        await tx.query(`insert into participants (event_id, user_id, display_name, avatar) values ($1, $2, $3, $4)`, [
          event.id,
          user.id,
          input.name,
          input.avatar,
        ])
      })
    } catch (err) {
      if (isUniqueViolation(err)) throw new HttpError(409, 'You’re already part of this event.', { code: 'ALREADY_JOINED', eventId: event.id })
      throw err
    }

    const base = appUrl(ctx.req)
    await sendMail(ctx.db, {
      kind: 'joined',
      userId: user.id,
      eventId: event.id,
      to: user.email,
      subject: `You’re in: ${event.name}`,
      heading: `You’ve joined ${event.name}`,
      paragraphs: [
        `${event.organizer_name} will start the draw soon. We’ll email you as soon as your Secret Santa is ready.`,
        `Gift exchange: ${formatDate(event.exchange_date)}. In the meantime, add a few ideas to your wishlist so your Santa knows what you’d love.`,
      ],
      cta: {
        label: 'Open the event',
        url: personalLink ? `${personalLink}&next=${encodeURIComponent(`/e/${event.id}`)}` : `${base}/e/${event.id}`,
      },
    })

    return new Status(201, { eventId: event.id, personalLink })
  }),

  route('GET', '/api/events/:id', async (ctx) => {
    const m = await membership(ctx)
    const { event } = m
    const participants = await ctx.db.query<{
      id: string
      display_name: string
      avatar: string | null
      joined_at: string
      is_me: boolean
      email: string
      has_wishlist: boolean
    }>(
      `select p.id, p.display_name, p.avatar, p.joined_at, p.user_id = $2 as is_me, u.email,
              (exists (select 1 from wishlist_items i where i.participant_id = p.id)
               or exists (select 1 from wishlists w where w.participant_id = p.id
                          and coalesce(w.interests, w.colors, w.sizes, w.dislikes, w.notes) is not null)) as has_wishlist
       from participants p join users u on u.id = p.user_id
       where p.event_id = $1 order by p.joined_at, p.id`,
      [event.id, m.user.id],
    )
    const announcements = await ctx.db.query<{ id: string; body: string; created_at: string }>(
      `select id, body, created_at from announcements where event_id = $1 order by created_at desc`,
      [event.id],
    )
    const exclusions = m.isOrganizer
      ? await ctx.db.query<{ id: string; giver_id: string; recipient_id: string }>(
          `select id, giver_id, recipient_id from exclusions where event_id = $1 order by created_at`,
          [event.id],
        )
      : null

    let opened: number | null = null
    let myAssignment: { opened: boolean } | null = null
    if (event.status === 'drawn') {
      const [s] = await ctx.db.query<{ opened: number }>(
        `select count(revealed_at)::int as opened from assignments where event_id = $1`,
        [event.id],
      )
      opened = s.opened
      if (m.participant) {
        const [a] = await ctx.db.query<{ revealed_at: string | null }>(
          `select revealed_at from assignments where event_id = $1 and giver_id = $2`,
          [event.id, m.participant.id],
        )
        myAssignment = { opened: Boolean(a?.revealed_at) }
      }
    }

    return {
      event: eventView(event, { includeInvite: true }),
      role: {
        isOrganizer: m.isOrganizer,
        isParticipant: Boolean(m.participant),
        participantId: m.participant?.id ?? null,
        name: m.participant?.display_name ?? m.user.name,
      },
      participants: participants.map((p) => ({
        id: p.id,
        name: p.display_name,
        avatar: p.avatar,
        joinedAt: p.joined_at,
        isMe: p.is_me,
        hasWishlist: p.has_wishlist,
        ...(m.isOrganizer ? { email: p.email } : {}),
      })),
      // Response keys deliberately avoid the word used for assignments.
      exclusions: exclusions?.map((x) => ({ id: x.id, giverId: x.giver_id, excludedId: x.recipient_id })) ?? null,
      announcements: announcements.map((a) => ({ id: a.id, body: a.body, createdAt: a.created_at })),
      draw: { status: event.status, drawnAt: event.drawn_at, total: participants.length, opened },
      myAssignment,
    }
  }),

  route('PATCH', '/api/events/:id', async (ctx) => {
    const m = await membership(ctx)
    requireOrganizer(m)
    const input = parse(updateEventSchema, await ctx.body()) as Record<string, unknown>
    const provided = Object.keys(input).filter((k) => input[k] !== undefined && k in UPDATABLE)
    if (!provided.length) return { ok: true }
    if (m.event.status === 'drawn') {
      const locked = provided.filter((k) => LOCKED_AFTER_DRAW.includes(k))
      if (locked.length) throw new HttpError(409, 'The name, budget and joining deadline can’t change after the draw.')
    }
    const e = m.event
    const merged = {
      exchangeDate: (input.exchangeDate as string | undefined) ?? e.exchange_date,
      joinDeadline: (input.joinDeadline as string | undefined) ?? e.join_deadline,
      budgetMin: input.budgetMin !== undefined ? (input.budgetMin as number | null) : e.budget_min,
      budgetMax: input.budgetMax !== undefined ? (input.budgetMax as number | null) : e.budget_max,
    }
    const datesChanged = input.exchangeDate !== undefined || input.joinDeadline !== undefined
    checkEventRules(merged, todayIn(e.timezone), { checkPast: datesChanged })

    const sets = provided.map((k, i) => `${UPDATABLE[k]} = $${i + 2}`)
    await ctx.db.query(`update events set ${sets.join(', ')}, updated_at = now() where id = $1`, [e.id, ...provided.map((k) => input[k])])
    return { ok: true }
  }),

  route('POST', '/api/events/:id/leave', async (ctx) => {
    const m = await membership(ctx)
    requireParticipant(m)
    requireOpen(m.event)
    await ctx.db.query(`delete from participants where id = $1`, [m.participant.id])
    return { ok: true }
  }),

  route('DELETE', '/api/events/:id/participants/:pid', async (ctx) => {
    const m = await membership(ctx)
    requireOrganizer(m)
    requireOpen(m.event)
    assertUuid(ctx.params.pid, 'Participant not found')
    const rows = await ctx.db.query(`delete from participants where id = $1 and event_id = $2 returning id`, [ctx.params.pid, m.event.id])
    if (!rows.length) throw new HttpError(404, 'Participant not found')
    return { ok: true }
  }),

  route('POST', '/api/events/:id/exclusions', async (ctx) => {
    const m = await membership(ctx)
    requireOrganizer(m)
    requireOpen(m.event)
    const input = parse(exclusionSchema, await ctx.body())
    if (input.giverId === input.recipientId) throw new HttpError(400, 'Choose two different people.')
    const [{ n }] = await ctx.db.query<{ n: number }>(
      `select count(*)::int as n from participants where event_id = $1 and id in ($2, $3)`,
      [m.event.id, input.giverId, input.recipientId],
    )
    if (n !== 2) throw new HttpError(400, 'Both people must be participants in this event.')
    const insert = `insert into exclusions (event_id, giver_id, recipient_id) values ($1, $2, $3) on conflict do nothing`
    await ctx.db.query(insert, [m.event.id, input.giverId, input.recipientId])
    if (input.mutual) await ctx.db.query(insert, [m.event.id, input.recipientId, input.giverId])
    return new Status(201, { ok: true })
  }),

  route('DELETE', '/api/events/:id/exclusions/:xid', async (ctx) => {
    const m = await membership(ctx)
    requireOrganizer(m)
    requireOpen(m.event)
    assertUuid(ctx.params.xid, 'Exclusion not found')
    const [x] = await ctx.db.query<{ giver_id: string; recipient_id: string }>(
      `delete from exclusions where id = $1 and event_id = $2 returning giver_id, recipient_id`,
      [ctx.params.xid, m.event.id],
    )
    if (!x) throw new HttpError(404, 'Exclusion not found')
    await ctx.db.query(`delete from exclusions where event_id = $1 and giver_id = $2 and recipient_id = $3`, [
      m.event.id,
      x.recipient_id,
      x.giver_id,
    ])
    return { ok: true }
  }),

  route('POST', '/api/events/:id/announcements', async (ctx) => {
    const m = await membership(ctx)
    requireOrganizer(m)
    const { body } = parse(announcementSchema, await ctx.body())
    const [row] = await ctx.db.query<{ id: string }>(`insert into announcements (event_id, body) values ($1, $2) returning id`, [
      m.event.id,
      body,
    ])
    return new Status(201, { id: row.id })
  }),

  route('DELETE', '/api/events/:id/announcements/:aid', async (ctx) => {
    const m = await membership(ctx)
    requireOrganizer(m)
    assertUuid(ctx.params.aid, 'Announcement not found')
    const rows = await ctx.db.query(`delete from announcements where id = $1 and event_id = $2 returning id`, [ctx.params.aid, m.event.id])
    if (!rows.length) throw new HttpError(404, 'Announcement not found')
    return { ok: true }
  }),
]
