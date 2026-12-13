import { assignmentAad, decryptRecipient, encryptRecipient, recipientTag } from '../crypto'
import type { Db } from '../db'
import { drawAssignments, isValidAssignment, type DrawResult, type Exclusion } from '../draw'
import {
  assertUuid,
  EVENT_COLUMNS,
  membership,
  requireOrganizer,
  requireParticipant,
  route,
  Status,
  type Ctx,
  type EventRow,
  type Route,
} from '../context'
import { sendMail } from '../email'
import { appUrl, HttpError } from '../http'
import { itemPatchSchema, itemSchema, parse, redrawSchema, wishlistSchema } from '../validation'

const MAX_ITEMS = 30

type Person = { id: string; display_name: string; user_id: string; email: string }

function listNames(names: string[]): string {
  if (names.length <= 1) return names.join('')
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

function explainFailure(result: Exclude<DrawResult, { ok: true }>, people: Person[]): string {
  const names = listNames(result.stuck.map((id) => people.find((p) => p.id === id)?.display_name ?? 'Someone'))
  switch (result.reason) {
    case 'too_few':
      return 'You need at least 3 participants to start the draw.'
    case 'blocked_giver':
      return `${names} can’t give a gift to anyone with the current exclusions. Remove one of their exclusions and try again.`
    case 'blocked_recipient':
      return `Nobody is allowed to give ${names} a gift with the current exclusions. Remove one of the exclusions and try again.`
    case 'impossible':
      return 'These exclusions make a fair draw impossible — there’s no way to match everyone. Remove one or two exclusions and try again.'
  }
}

async function performDraw(ctx: Ctx, redraw: boolean) {
  const m = await membership(ctx)
  requireOrganizer(m)
  if (redraw) {
    const { confirmName } = parse(redrawSchema, await ctx.body())
    if (confirmName.trim().toLowerCase() !== m.event.name.trim().toLowerCase()) {
      throw new HttpError(400, 'Type the event name exactly as shown to confirm the redraw.')
    }
  }

  const eventId = m.event.id
  const outcome = await ctx.db.tx(async (tx) => {
    const [ev] = await tx.query<EventRow>(`select ${EVENT_COLUMNS} from events where id = $1 for update`, [eventId])
    if (!redraw && ev.status !== 'open') throw new HttpError(409, 'The draw has already been made for this event.')
    if (redraw && ev.status !== 'drawn') throw new HttpError(409, 'There’s no draw to redo yet.')
    if (redraw && ev.exchange_passed) throw new HttpError(409, 'The exchange date has passed, so the draw can no longer be redone.')

    const people = await tx.query<Person>(
      `select p.id, p.display_name, p.user_id, u.email from participants p join users u on u.id = p.user_id
       where p.event_id = $1 order by p.joined_at`,
      [eventId],
    )
    if (people.length < 3) {
      throw new HttpError(422, `You need at least 3 participants to start the draw — right now there ${people.length === 1 ? 'is 1' : `are ${people.length}`}.`)
    }
    const exclusions = (
      await tx.query<{ giver_id: string; recipient_id: string }>(`select giver_id, recipient_id from exclusions where event_id = $1`, [eventId])
    ).map((x) => [x.giver_id, x.recipient_id] as Exclusion)

    const ids = people.map((p) => p.id)
    const result = drawAssignments(ids, exclusions)
    if (!result.ok) throw new HttpError(422, explainFailure(result, people), { reason: result.reason })
    if (!isValidAssignment(ids, exclusions, result.pairs)) throw new Error('Draw failed validation')

    const version = ev.draw_version + 1
    if (redraw) await tx.query(`delete from assignments where event_id = $1`, [eventId])
    for (const [giver, recipient] of result.pairs) {
      await tx.query(
        `insert into assignments (event_id, giver_id, recipient_cipher, recipient_tag, draw_version) values ($1, $2, $3, $4, $5)`,
        [eventId, giver, encryptRecipient(recipient, assignmentAad(eventId, giver)), recipientTag(eventId, recipient), version],
      )
    }
    await tx.query(`update events set status = 'drawn', draw_version = $2, drawn_at = now(), updated_at = now() where id = $1`, [
      eventId,
      version,
    ])
    return { people, version }
  })

  const url = `${appUrl(ctx.req)}/e/${eventId}/reveal`
  await Promise.allSettled(
    outcome.people.map((p) =>
      sendMail(ctx.db, {
        kind: redraw ? 'redraw' : 'assignment_ready',
        userId: p.user_id,
        eventId,
        to: p.email,
        dedupeKey: `assignment:${eventId}:v${outcome.version}:${p.user_id}`,
        subject: redraw ? `New draw for ${m.event.name}` : `Your Secret Santa for ${m.event.name} is ready`,
        heading: redraw ? 'The draw was redone' : 'Your Secret Santa is ready',
        paragraphs: redraw
          ? [`${m.event.organizer_name} redid the draw for ${m.event.name}, so you have a new person to gift. Your previous match no longer applies.`]
          : [`The draw for ${m.event.name} is done. Open your gift to find out who you’re buying for — it’s a secret only you can see.`],
        cta: { label: 'Open your gift', url },
      }),
    ),
  )
  return { ok: true, participantCount: outcome.people.length }
}

async function loadWishlist(db: Db, participantId: string) {
  const [w] = await db.query<{ interests: string | null; colors: string | null; sizes: string | null; dislikes: string | null; notes: string | null }>(
    `select interests, colors, sizes, dislikes, notes from wishlists where participant_id = $1`,
    [participantId],
  )
  const items = await db.query<{ id: string; title: string; url: string | null; description: string | null; price: string | null }>(
    `select id, title, url, description, price from wishlist_items where participant_id = $1 order by created_at, id`,
    [participantId],
  )
  return {
    wishlist: w ?? { interests: null, colors: null, sizes: null, dislikes: null, notes: null },
    items,
  }
}

export const santaRoutes: Route[] = [
  route('POST', '/api/events/:id/draw', (ctx) => performDraw(ctx, false)),
  route('POST', '/api/events/:id/redraw', (ctx) => performDraw(ctx, true)),

  /** The only endpoint that ever returns assignment data: the caller's own, nothing else. */
  route('GET', '/api/events/:id/my-assignment', async (ctx) => {
    const m = await membership(ctx)
    if (!m.participant) throw new HttpError(403, 'Only participants have a Secret Santa assignment.')
    if (m.event.status !== 'drawn') throw new HttpError(409, 'The draw hasn’t happened yet. You’ll get an email when it does.')
    const [a] = await ctx.db.query<{ recipient_cipher: string; revealed_at: string | null }>(
      `select recipient_cipher, revealed_at from assignments where event_id = $1 and giver_id = $2`,
      [m.event.id, m.participant.id],
    )
    if (!a) throw new HttpError(404, 'We couldn’t find your assignment. Ask the organizer to check the draw.')
    const recipientId = decryptRecipient(a.recipient_cipher, assignmentAad(m.event.id, m.participant.id))
    const [r] = await ctx.db.query<{ id: string; display_name: string; avatar: string | null }>(
      `select id, display_name, avatar from participants where id = $1 and event_id = $2`,
      [recipientId, m.event.id],
    )
    if (!r) throw new HttpError(404, 'We couldn’t find your assignment. Ask the organizer to check the draw.')
    const { wishlist, items } = await loadWishlist(ctx.db, r.id)
    return {
      recipient: { id: r.id, name: r.display_name, avatar: r.avatar },
      wishlist,
      items,
      openedAt: a.revealed_at,
      event: {
        name: m.event.name,
        currency: m.event.currency,
        budget: m.event.budget,
        budgetMin: m.event.budget_min,
        budgetMax: m.event.budget_max,
        exchangeDate: m.event.exchange_date,
        location: m.event.location,
      },
    }
  }),

  route('POST', '/api/events/:id/my-assignment/opened', async (ctx) => {
    const m = await membership(ctx)
    requireParticipant(m)
    await ctx.db.query(`update assignments set revealed_at = coalesce(revealed_at, now()) where event_id = $1 and giver_id = $2`, [
      m.event.id,
      m.participant.id,
    ])
    return { ok: true }
  }),

  route('GET', '/api/events/:id/wishlist', async (ctx) => {
    const m = await membership(ctx)
    requireParticipant(m)
    return loadWishlist(ctx.db, m.participant.id)
  }),

  route('PUT', '/api/events/:id/wishlist', async (ctx) => {
    const m = await membership(ctx)
    requireParticipant(m)
    const w = parse(wishlistSchema, await ctx.body())
    await ctx.db.query(
      `insert into wishlists (participant_id, interests, colors, sizes, dislikes, notes) values ($1, $2, $3, $4, $5, $6)
       on conflict (participant_id) do update set interests = excluded.interests, colors = excluded.colors,
         sizes = excluded.sizes, dislikes = excluded.dislikes, notes = excluded.notes, updated_at = now()`,
      [m.participant.id, w.interests, w.colors, w.sizes, w.dislikes, w.notes],
    )
    return { ok: true }
  }),

  route('POST', '/api/events/:id/wishlist/items', async (ctx) => {
    const m = await membership(ctx)
    requireParticipant(m)
    const item = parse(itemSchema, await ctx.body())
    const [{ n }] = await ctx.db.query<{ n: number }>(`select count(*)::int as n from wishlist_items where participant_id = $1`, [m.participant.id])
    if (n >= MAX_ITEMS) throw new HttpError(400, `You can add up to ${MAX_ITEMS} gift ideas.`)
    const [row] = await ctx.db.query(
      `insert into wishlist_items (participant_id, title, url, description, price) values ($1, $2, $3, $4, $5)
       returning id, title, url, description, price`,
      [m.participant.id, item.title, item.url, item.description, item.price],
    )
    return new Status(201, { item: row })
  }),

  route('PATCH', '/api/events/:id/wishlist/items/:iid', async (ctx) => {
    const m = await membership(ctx)
    requireParticipant(m)
    assertUuid(ctx.params.iid, 'Gift idea not found')
    const patch = parse(itemPatchSchema, await ctx.body()) as Record<string, unknown>
    const [existing] = await ctx.db.query<{ id: string }>(`select id from wishlist_items where id = $1 and participant_id = $2`, [
      ctx.params.iid,
      m.participant.id,
    ])
    if (!existing) throw new HttpError(404, 'Gift idea not found')
    const keys = ['title', 'url', 'description', 'price'].filter((k) => patch[k] !== undefined)
    if (keys.length) {
      await ctx.db.query(`update wishlist_items set ${keys.map((k, i) => `${k} = $${i + 2}`).join(', ')} where id = $1`, [
        existing.id,
        ...keys.map((k) => patch[k]),
      ])
    }
    return { ok: true }
  }),

  route('DELETE', '/api/events/:id/wishlist/items/:iid', async (ctx) => {
    const m = await membership(ctx)
    requireParticipant(m)
    assertUuid(ctx.params.iid, 'Gift idea not found')
    const rows = await ctx.db.query(`delete from wishlist_items where id = $1 and participant_id = $2 returning id`, [
      ctx.params.iid,
      m.participant.id,
    ])
    if (!rows.length) throw new HttpError(404, 'Gift idea not found')
    return { ok: true }
  }),
]
