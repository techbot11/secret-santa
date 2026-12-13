import { beforeAll, describe, expect, it } from 'vitest'
import { connectPglite, setDb, type Db } from './db'
import { handle } from './app'

let db: Db
beforeAll(async () => {
  db = await connectPglite('memory')
  setDb(db)
})

let counter = 0
const newEmail = () => `user${++counter}@example.com`
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)

class Client {
  cookie = ''
  async req(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const res = await handle(
      new Request(`http://localhost${path}`, {
        method,
        headers: {
          ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
          ...(this.cookie ? { cookie: this.cookie } : {}),
          ...headers,
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      }),
    )
    for (const c of res.headers.getSetCookie()) {
      this.cookie = /Max-Age=0/.test(c) ? '' : c.split(';')[0]
    }
    const text = await res.text()
    return { status: res.status, data: text ? JSON.parse(text) : null, raw: text }
  }
  get = (p: string) => this.req('GET', p)
  post = (p: string, b: unknown = {}) => this.req('POST', p, b)
  put = (p: string, b: unknown = {}) => this.req('PUT', p, b)
  patch = (p: string, b: unknown = {}) => this.req('PATCH', p, b)
  del = (p: string) => this.req('DELETE', p)
}

function eventInput(overrides: Record<string, unknown> = {}) {
  return {
    name: 'Family Christmas',
    description: 'Our yearly exchange',
    organizerName: 'Olivia',
    exchangeDate: inDays(20),
    joinDeadline: inDays(10),
    budget: 1000,
    currency: 'INR',
    timezone: 'Asia/Kolkata',
    takingPart: true,
    email: newEmail(),
    ...overrides,
  }
}

async function createGroup(size: number, opts: { organizerTakesPart?: boolean } = {}) {
  const organizer = new Client()
  const created = await organizer.post('/api/events', eventInput({ takingPart: opts.organizerTakesPart ?? true }))
  expect(created.status).toBe(201)
  const eventId: string = created.data.event.id
  const code: string = created.data.event.inviteCode
  const members: Client[] = opts.organizerTakesPart === false ? [] : [organizer]
  while (members.length < size) {
    const c = new Client()
    const r = await c.post(`/api/invite/${code}/join`, { name: `Guest ${members.length}`, email: newEmail() })
    expect(r.status).toBe(201)
    members.push(c)
  }
  return { organizer, members, eventId, code }
}

describe('events and joining', () => {
  it('creates an event for a signed-out organizer and signs them in', async () => {
    const c = new Client()
    const r = await c.post('/api/events', eventInput())
    expect(r.status).toBe(201)
    expect(r.data.personalLink).toMatch(/\/auth\/verify\?token=/)
    expect(c.cookie).toMatch(/^ss_session=/)
    const me = await c.get('/api/me')
    expect(me.data.user.name).toBe('Olivia')
    expect(me.data.events).toHaveLength(1)
  })

  it('validates input with field-level messages', async () => {
    const c = new Client()
    const r = await c.post('/api/events', eventInput({ name: '', joinDeadline: inDays(30) }))
    expect(r.status).toBe(400)
    expect(r.data.fields.name).toBeTruthy()
    const r2 = await c.post('/api/events', eventInput({ joinDeadline: inDays(30) }))
    expect(r2.status).toBe(400)
    expect(r2.data.fields.joinDeadline).toMatch(/deadline/i)
  })

  it('shows a public invite preview without participant details', async () => {
    const { code } = await createGroup(2)
    const r = await new Client().get(`/api/invite/${code}`)
    expect(r.status).toBe(200)
    expect(r.data.event.name).toBe('Family Christmas')
    expect(r.data.participantCount).toBe(2)
    expect(r.raw).not.toContain('example.com')
    expect(r.data.participants).toBeUndefined()
  })

  it('prevents duplicate registration', async () => {
    const { code, members } = await createGroup(2)
    const again = await members[1].post(`/api/invite/${code}/join`, { name: 'Again' })
    expect(again.status).toBe(409)
    expect(again.data.code).toBe('ALREADY_JOINED')
  })

  it('does not sign a stranger into an existing account by email', async () => {
    const owner = new Client()
    const email = newEmail()
    await owner.post('/api/events', eventInput({ email }))
    const { code } = await createGroup(1)
    const stranger = new Client()
    const r = await stranger.post(`/api/invite/${code}/join`, { name: 'Imposter', email })
    expect(r.status).toBe(409)
    expect(r.data.code).toBe('EMAIL_EXISTS')
    expect(stranger.cookie).toBe('')
  })

  it('blocks non-members and anonymous users from event internals', async () => {
    const { eventId } = await createGroup(2)
    expect((await new Client().get(`/api/events/${eventId}`)).status).toBe(401)
    const outsider = new Client()
    await outsider.post('/api/events', eventInput())
    expect((await outsider.get(`/api/events/${eventId}`)).status).toBe(404)
    expect((await outsider.get(`/api/events/not-a-uuid`)).status).toBe(404)
  })

  it('closes joining after the deadline', async () => {
    const { eventId, code } = await createGroup(1)
    await db.query(`update events set join_deadline = current_date - 3, exchange_date = current_date + 3 where id = $1`, [eventId])
    const r = await new Client().post(`/api/invite/${code}/join`, { name: 'Late', email: newEmail() })
    expect(r.status).toBe(409)
    expect(r.data.error).toMatch(/closed/i)
  })

  it('rejects mutating requests from another origin', async () => {
    const c = new Client()
    const r = await c.req('POST', '/api/events', eventInput(), { origin: 'https://evil.example' })
    expect(r.status).toBe(403)
  })

  it('only lets the organizer edit, and hides emails from participants', async () => {
    const { organizer, members, eventId } = await createGroup(3)
    expect((await members[1].patch(`/api/events/${eventId}`, { name: 'Hacked' })).status).toBe(403)
    expect((await organizer.patch(`/api/events/${eventId}`, { location: 'Grandma’s house' })).status).toBe(200)
    const asMember = await members[1].get(`/api/events/${eventId}`)
    expect(asMember.raw).not.toContain('@example.com')
    const asOrganizer = await organizer.get(`/api/events/${eventId}`)
    expect(asOrganizer.raw).toContain('@example.com')
  })
})

describe('draw and assignments', () => {
  it('requires at least 3 participants and only the organizer can draw', async () => {
    const small = await createGroup(2)
    const r = await small.organizer.post(`/api/events/${small.eventId}/draw`)
    expect(r.status).toBe(422)
    const { members, eventId } = await createGroup(3)
    expect((await members[1].post(`/api/events/${eventId}/draw`)).status).toBe(403)
  })

  it('draws exactly once under concurrent requests', async () => {
    const { organizer, eventId } = await createGroup(4)
    const [a, b] = await Promise.all([
      organizer.post(`/api/events/${eventId}/draw`),
      organizer.post(`/api/events/${eventId}/draw`),
    ])
    expect([a.status, b.status].sort()).toEqual([200, 409])
    const rows = await db.query<{ n: number }>(`select count(*)::int as n from assignments where event_id = $1`, [eventId])
    expect(rows[0].n).toBe(4)
  })

  it('gives each participant only their own valid assignment', async () => {
    const { organizer, members, eventId } = await createGroup(5)
    expect((await organizer.post(`/api/events/${eventId}/draw`)).status).toBe(200)
    const recipients = new Set<string>()
    for (const m of members) {
      const dash = await m.get(`/api/events/${eventId}`)
      expect(dash.raw).not.toMatch(/recipient/i)
      const mine = await m.get(`/api/events/${eventId}/my-assignment`)
      expect(mine.status).toBe(200)
      expect(mine.data.recipient.id).not.toBe(dash.data.role.participantId)
      expect(Object.keys(mine.data)).not.toContain('pairs')
      recipients.add(mine.data.recipient.id)
    }
    expect(recipients.size).toBe(5)
    // Raw database rows do not reveal recipients.
    const raw = await db.query<{ recipient_cipher: string }>(`select recipient_cipher from assignments where event_id = $1`, [eventId])
    for (const row of raw) for (const id of recipients) expect(row.recipient_cipher).not.toContain(id)
  })

  it('does not give a non-participating organizer any assignment', async () => {
    const { organizer, eventId } = await createGroup(3, { organizerTakesPart: false })
    expect((await organizer.post(`/api/events/${eventId}/draw`)).status).toBe(200)
    expect((await organizer.get(`/api/events/${eventId}/my-assignment`)).status).toBe(403)
  })

  it('closes joining and participant removal after the draw', async () => {
    const { organizer, eventId, code } = await createGroup(3)
    await organizer.post(`/api/events/${eventId}/draw`)
    expect((await new Client().post(`/api/invite/${code}/join`, { name: 'Late', email: newEmail() })).status).toBe(409)
    const dash = await organizer.get(`/api/events/${eventId}`)
    const pid = dash.data.participants[1].id
    expect((await organizer.del(`/api/events/${eventId}/participants/${pid}`)).status).toBe(409)
  })

  it('respects exclusions and explains impossible draws', async () => {
    const { organizer, eventId } = await createGroup(3)
    const dash = await organizer.get(`/api/events/${eventId}`)
    const [a, b, c] = dash.data.participants.map((p: { id: string }) => p.id)
    await organizer.post(`/api/events/${eventId}/exclusions`, { giverId: a, recipientId: b, mutual: false })
    await organizer.post(`/api/events/${eventId}/exclusions`, { giverId: a, recipientId: c, mutual: false })
    const r = await organizer.post(`/api/events/${eventId}/draw`)
    expect(r.status).toBe(422)
    expect(r.data.error).toContain('Olivia')
  })

  it('redraw needs the event name and keeps assignments valid', async () => {
    const { organizer, members, eventId } = await createGroup(4)
    await organizer.post(`/api/events/${eventId}/draw`)
    expect((await organizer.post(`/api/events/${eventId}/redraw`, { confirmName: 'nope' })).status).toBe(400)
    expect((await members[2].post(`/api/events/${eventId}/redraw`, { confirmName: 'Family Christmas' })).status).toBe(403)
    expect((await organizer.post(`/api/events/${eventId}/redraw`, { confirmName: 'family christmas' })).status).toBe(200)
    const set = new Set<string>()
    for (const m of members) set.add((await m.get(`/api/events/${eventId}/my-assignment`)).data.recipient.id)
    expect(set.size).toBe(4)
  })
})

describe('wishlists', () => {
  it('is visible to its owner and their Secret Santa only', async () => {
    const { organizer, members, eventId } = await createGroup(3)
    for (const m of members) {
      await m.put(`/api/events/${eventId}/wishlist`, { interests: 'Board games' })
      const item = await m.post(`/api/events/${eventId}/wishlist/items`, { title: 'Scarf', url: 'https://example.com/scarf' })
      expect(item.status).toBe(201)
    }
    const bad = await members[0].post(`/api/events/${eventId}/wishlist/items`, { title: 'x', url: 'javascript:alert(1)' })
    expect(bad.status).toBe(400)

    await organizer.post(`/api/events/${eventId}/draw`)
    const mine = await members[0].get(`/api/events/${eventId}/my-assignment`)
    expect(mine.data.wishlist.interests).toBe('Board games')
    expect(mine.data.items[0].title).toBe('Scarf')

    // Someone else's item can't be edited or deleted.
    const own = await members[1].get(`/api/events/${eventId}/wishlist`)
    const itemId = own.data.items[0].id
    expect((await members[2].patch(`/api/events/${eventId}/wishlist/items/${itemId}`, { title: 'Mine now' })).status).toBe(404)
    expect((await members[2].del(`/api/events/${eventId}/wishlist/items/${itemId}`)).status).toBe(404)
  })
})

describe('sign-in links', () => {
  it('a verified email sign-in revokes sessions created by someone who used that email first', async () => {
    const { code } = await createGroup(1)
    const victimEmail = newEmail()
    const squatter = new Client()
    expect((await squatter.post(`/api/invite/${code}/join`, { name: 'Squatter', email: victimEmail })).status).toBe(201)

    const victim = new Client()
    const link = await victim.post('/api/auth/request-link', { email: victimEmail })
    expect(link.data.devLink).toBeTruthy()
    const token = new URL(link.data.devLink).searchParams.get('token')
    expect((await victim.post('/api/auth/verify', { token })).status).toBe(200)
    expect((await victim.get('/api/me')).data.user.email).toBe(victimEmail)
    expect((await squatter.get('/api/me')).data.user).toBeNull()

    // Magic links are single use.
    expect((await new Client().post('/api/auth/verify', { token })).status).toBe(400)
  })

  it('does not reveal whether an email has an account', async () => {
    const r = await new Client().post('/api/auth/request-link', { email: 'nobody@example.com' })
    expect(r.status).toBe(200)
    expect(r.data.ok).toBe(true)
  })
})
