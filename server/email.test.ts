import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { connectPglite, type Db } from './db'
import { emailProvider, parseSender, providerRequest, sendMail } from './email'

const mail = { to: 'guest@example.com', subject: 'Hi', html: '<p>Hi</p>', text: 'Hi' }

describe('emailProvider', () => {
  it('is off with no keys', () => {
    expect(emailProvider({})).toBeNull()
  })
  it('uses Resend when only its key is set', () => {
    expect(emailProvider({ RESEND_API_KEY: 'r' })).toBe('resend')
  })
  it('uses Brevo when its key and a sender are set', () => {
    expect(emailProvider({ BREVO_API_KEY: 'b', EMAIL_FROM: 'santa@example.com' })).toBe('brevo')
  })
  it('keeps Brevo off without a sender, since Brevo has no default', () => {
    expect(emailProvider({ BREVO_API_KEY: 'b' })).toBeNull()
    expect(emailProvider({ BREVO_API_KEY: 'b', EMAIL_FROM: '  ' })).toBeNull()
  })
  it('prefers Resend when both keys are set', () => {
    expect(emailProvider({ RESEND_API_KEY: 'r', BREVO_API_KEY: 'b', EMAIL_FROM: 's@example.com' })).toBe('resend')
  })
  it('follows EMAIL_PROVIDER when set', () => {
    const both = { RESEND_API_KEY: 'r', BREVO_API_KEY: 'b', EMAIL_FROM: 's@example.com' }
    expect(emailProvider({ ...both, EMAIL_PROVIDER: 'Brevo' })).toBe('brevo')
    expect(emailProvider({ ...both, EMAIL_PROVIDER: 'resend' })).toBe('resend')
  })
  it('is off when EMAIL_PROVIDER names a provider whose key is missing', () => {
    expect(emailProvider({ RESEND_API_KEY: 'r', EMAIL_PROVIDER: 'brevo', EMAIL_FROM: 's@example.com' })).toBeNull()
  })
})

describe('parseSender', () => {
  it('splits a name and address', () => {
    expect(parseSender('Secret Santa <santa@example.com>')).toEqual({ name: 'Secret Santa', email: 'santa@example.com' })
  })
  it('handles a quoted name', () => {
    expect(parseSender('"Office Santa" <hq@example.com>')).toEqual({ name: 'Office Santa', email: 'hq@example.com' })
  })
  it('names a bare address Secret Santa', () => {
    expect(parseSender(' santa@example.com ')).toEqual({ name: 'Secret Santa', email: 'santa@example.com' })
  })
})

describe('providerRequest', () => {
  it('builds a Brevo request', () => {
    const { url, init } = providerRequest('brevo', mail, { BREVO_API_KEY: 'key-b', EMAIL_FROM: 'Santa <s@example.com>' })
    expect(url).toBe('https://api.brevo.com/v3/smtp/email')
    expect(init.headers).toMatchObject({ 'api-key': 'key-b', 'content-type': 'application/json' })
    expect(JSON.parse(init.body as string)).toEqual({
      sender: { name: 'Santa', email: 's@example.com' },
      to: [{ email: 'guest@example.com' }],
      subject: 'Hi',
      htmlContent: '<p>Hi</p>',
      textContent: 'Hi',
    })
  })
  it('builds a Resend request', () => {
    const { url, init } = providerRequest('resend', mail, { RESEND_API_KEY: 'key-r', EMAIL_FROM: 'Santa <s@example.com>' })
    expect(url).toBe('https://api.resend.com/emails')
    expect(init.headers).toMatchObject({ authorization: 'Bearer key-r' })
    expect(JSON.parse(init.body as string)).toMatchObject({ from: 'Santa <s@example.com>', to: ['guest@example.com'] })
  })
})

describe('sendMail with Brevo', () => {
  let db: Db
  let userId: string
  const saved = { ...process.env }

  beforeAll(async () => {
    db = await connectPglite('memory')
    const rows = await db.query<{ id: string }>(`insert into users (email, name) values ('guest@example.com', 'Guest') returning id`)
    userId = rows[0].id
  })

  afterEach(() => {
    process.env = { ...saved }
    vi.unstubAllGlobals()
  })

  const send = (dedupeKey?: string) =>
    sendMail(db, { kind: 'test', userId, to: 'guest@example.com', subject: 'Hi', heading: 'Hello', paragraphs: ['Body'], dedupeKey })

  it('sends through Brevo and records it as sent', async () => {
    process.env.BREVO_API_KEY = 'key-b'
    process.env.EMAIL_FROM = 'Santa <s@example.com>'
    delete process.env.RESEND_API_KEY
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response('{"messageId":"m1"}', { status: 201 }))
    vi.stubGlobal('fetch', fetchMock)

    expect(await send('brevo-ok')).toBe('sent')
    expect(fetchMock).toHaveBeenCalledOnce()
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.brevo.com/v3/smtp/email')
    const [row] = await db.query<{ status: string }>(`select status from notifications where dedupe_key = 'brevo-ok'`)
    expect(row.status).toBe('sent')
  })

  it('records a rejected send as failed', async () => {
    process.env.BREVO_API_KEY = 'key-b'
    process.env.EMAIL_FROM = 's@example.com'
    delete process.env.RESEND_API_KEY
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"code":"unauthorized"}', { status: 401 })))
    vi.spyOn(console, 'error').mockImplementation(() => {})

    expect(await send('brevo-401')).toBe('failed')
  })

  it('skips without calling Brevo when the sender is missing', async () => {
    process.env.BREVO_API_KEY = 'key-b'
    delete process.env.EMAIL_FROM
    delete process.env.RESEND_API_KEY
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    expect(await send()).toBe('skipped')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
