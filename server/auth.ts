import type { Db } from './db'
import { isUniqueViolation } from './db'
import type { Ctx } from './context'
import { hashToken, newToken } from './crypto'
import { emailEnabled, sendMail } from './email'
import { appUrl, HttpError, isDev, parseCookies, serializeCookie } from './http'

export interface User {
  id: string
  email: string
  name: string
  email_verified_at: string | null
}

const COOKIE = 'ss_session'
const SESSION_DAYS = 90
const USER_COLUMNS = 'id, email, name, email_verified_at'

const isSecure = (req: Request) => new URL(req.url).protocol === 'https:'

export async function getSessionUser(db: Db, req: Request): Promise<User | null> {
  const token = parseCookies(req.headers.get('cookie'))[COOKIE]
  if (!token) return null
  const rows = await db.query<User>(
    `select u.id, u.email, u.name, u.email_verified_at from sessions s join users u on u.id = s.user_id
     where s.token_hash = $1 and s.expires_at > now()`,
    [hashToken(token)],
  )
  return rows[0] ?? null
}

export async function startSession(ctx: Ctx, userId: string): Promise<void> {
  const token = newToken()
  await ctx.db.query(
    `insert into sessions (token_hash, user_id, expires_at) values ($1, $2, now() + make_interval(days => $3))`,
    [hashToken(token), userId, SESSION_DAYS],
  )
  ctx.cookies.push(serializeCookie(COOKIE, token, { maxAge: SESSION_DAYS * 86_400, secure: isSecure(ctx.req) }))
}

export async function endSession(ctx: Ctx): Promise<void> {
  const token = parseCookies(ctx.req.headers.get('cookie'))[COOKIE]
  if (token) await ctx.db.query(`delete from sessions where token_hash = $1`, [hashToken(token)])
  ctx.cookies.push(serializeCookie(COOKIE, '', { maxAge: 0, secure: isSecure(ctx.req) }))
}

export const safeNext = (next: unknown): next is string =>
  typeof next === 'string' && next.startsWith('/') && !next.startsWith('//') && !next.includes('\\') && next.length < 200

/**
 * personal: reusable link shown once after joining/creating (and emailed), so people can get back
 *           in on any device without a password. Creating a new one revokes the old one.
 * magic:    single-use, 30-minute link sent by email. Proves ownership of the address.
 */
export async function createLoginLink(db: Db, req: Request, userId: string, kind: 'personal' | 'magic', next?: string): Promise<string> {
  const token = newToken()
  if (kind === 'personal') await db.query(`delete from login_tokens where user_id = $1 and kind = 'personal'`, [userId])
  await db.query(
    `insert into login_tokens (token_hash, user_id, kind, expires_at)
     values ($1, $2, $3, case when $3 = 'magic' then now() + interval '30 minutes' else null end)`,
    [hashToken(token), userId, kind],
  )
  const url = new URL('/auth/verify', appUrl(req))
  url.searchParams.set('token', token)
  if (safeNext(next)) url.searchParams.set('next', next)
  return url.toString()
}

/** Returns the user id for a valid token, or null. */
export async function consumeLoginToken(db: Db, token: string): Promise<string | null> {
  return db.tx(async (tx) => {
    const [row] = await tx.query<{ user_id: string; kind: string; used_at: string | null; live: boolean; verified: boolean }>(
      `select t.user_id, t.kind, t.used_at, (t.expires_at is null or t.expires_at > now()) as live,
              u.email_verified_at is not null as verified
       from login_tokens t join users u on u.id = t.user_id where t.token_hash = $1 for update of t`,
      [hashToken(token)],
    )
    if (!row || !row.live) return null
    if (row.kind === 'magic') {
      if (row.used_at) return null
      await tx.query(`update login_tokens set used_at = now() where token_hash = $1`, [hashToken(token)])
      if (!row.verified) {
        // First proof of email ownership: anyone who registered this address before it was
        // verified loses their sessions and personal links.
        await tx.query(`update users set email_verified_at = now() where id = $1`, [row.user_id])
        await tx.query(`delete from sessions where user_id = $1`, [row.user_id])
        await tx.query(`delete from login_tokens where user_id = $1 and kind = 'personal'`, [row.user_id])
      }
    }
    return row.user_id
  })
}

export async function findUserByEmail(db: Db, email: string): Promise<User | null> {
  const rows = await db.query<User>(`select ${USER_COLUMNS} from users where email = $1`, [email])
  return rows[0] ?? null
}

/** Emails a magic link (rate limited). In development the link is returned so it can be shown on screen. */
export async function sendMagicLink(ctx: Ctx, user: User, next?: string): Promise<string | undefined> {
  const [{ n }] = await ctx.db.query<{ n: number }>(
    `select count(*)::int as n from login_tokens where user_id = $1 and kind = 'magic' and created_at > now() - interval '15 minutes'`,
    [user.id],
  )
  if (n >= 5) return undefined
  const link = await createLoginLink(ctx.db, ctx.req, user.id, 'magic', next)
  await sendMail(ctx.db, {
    kind: 'magic_link',
    userId: user.id,
    to: user.email,
    subject: 'Your Secret Santa sign-in link',
    heading: 'Here’s your sign-in link',
    paragraphs: [
      'Tap the button below to sign in. The link works once and expires in 30 minutes.',
      'If you didn’t ask for this, you can safely ignore this email.',
    ],
    cta: { label: 'Sign in', url: link },
  })
  return isDev() ? link : undefined
}

/**
 * Works out who is submitting a create/join form. Signed-in users act as themselves. A new email
 * creates a lightweight account and signs it in. An existing email never grants a session here:
 * we send a sign-in link instead, so nobody can take over an account by typing its address.
 */
export async function resolveActor(
  ctx: Ctx,
  input: { name: string; email?: string; next: string },
): Promise<{ user: User; personalLink?: string }> {
  const current = await ctx.user()
  if (current) return { user: current }
  if (!input.email) throw new HttpError(400, 'Email is required', { fields: { email: 'Email is required' } })

  const existing = await findUserByEmail(ctx.db, input.email)
  if (existing) {
    const devLink = await sendMagicLink(ctx, existing, input.next)
    throw new HttpError(
      409,
      emailEnabled()
        ? 'You already have an account with this email. We’ve emailed you a sign-in link — open it and you’ll come right back here.'
        : 'You already have an account with this email. Open your personal sign-in link to continue.',
      { code: 'EMAIL_EXISTS', ...(devLink ? { devLink } : {}) },
    )
  }

  let user: User
  try {
    ;[user] = await ctx.db.query<User>(`insert into users (email, name) values ($1, $2) returning ${USER_COLUMNS}`, [
      input.email,
      input.name,
    ])
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, 'This email was just registered. Please try again.', { code: 'EMAIL_EXISTS' })
    throw err
  }
  await startSession(ctx, user.id)
  ctx.setUser(user)
  const personalLink = await createLoginLink(ctx.db, ctx.req, user.id, 'personal')
  return { user, personalLink }
}
