import type { Db } from './db'
import { isDev } from './http'

export type EmailProvider = 'resend' | 'brevo'

/**
 * Picks the email provider from the environment. EMAIL_PROVIDER forces one; otherwise whichever API
 * key is set is used (Resend first if both are). Brevo also needs EMAIL_FROM, because it has no
 * default sender: without it email stays off rather than failing on every send.
 */
export function emailProvider(env: NodeJS.ProcessEnv = process.env): EmailProvider | null {
  const forced = env.EMAIL_PROVIDER?.trim().toLowerCase()
  const provider: EmailProvider | null =
    forced === 'resend' || forced === 'brevo'
      ? forced
      : env.RESEND_API_KEY
        ? 'resend'
        : env.BREVO_API_KEY
          ? 'brevo'
          : null
  if (provider === 'resend') return env.RESEND_API_KEY ? 'resend' : null
  if (provider === 'brevo') return env.BREVO_API_KEY && env.EMAIL_FROM?.trim() ? 'brevo' : null
  return null
}

export const emailEnabled = () => emailProvider() !== null

/** Splits `Secret Santa <santa@example.com>` (or a bare address) into a name and an address. */
export function parseSender(from: string): { name: string; email: string } {
  const m = /^\s*"?([^"<]*?)"?\s*<\s*([^>\s]+)\s*>\s*$/.exec(from)
  if (m) return { name: m[1].trim() || 'Secret Santa', email: m[2] }
  return { name: 'Secret Santa', email: from.trim() }
}

interface Outgoing {
  to: string
  subject: string
  html: string
  text: string
}

/** Builds the provider's HTTP request. Kept separate from sending so it can be tested. */
export function providerRequest(
  provider: EmailProvider,
  mail: Outgoing,
  env: NodeJS.ProcessEnv = process.env,
): { url: string; init: RequestInit } {
  if (provider === 'brevo') {
    return {
      url: 'https://api.brevo.com/v3/smtp/email',
      init: {
        method: 'POST',
        headers: { 'api-key': env.BREVO_API_KEY ?? '', accept: 'application/json', 'content-type': 'application/json' },
        body: JSON.stringify({
          sender: parseSender(env.EMAIL_FROM ?? ''),
          to: [{ email: mail.to }],
          subject: mail.subject,
          htmlContent: mail.html,
          textContent: mail.text,
        }),
      },
    }
  }
  return {
    url: 'https://api.resend.com/emails',
    init: {
      method: 'POST',
      headers: { authorization: `Bearer ${env.RESEND_API_KEY ?? ''}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        from: env.EMAIL_FROM?.trim() || 'Secret Santa <onboarding@resend.dev>',
        to: [mail.to],
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
      }),
    },
  }
}

let warnedMisconfigured = false
function warnIfMisconfigured() {
  if (warnedMisconfigured || process.env.APP_ENV === 'test') return
  const env = process.env
  if ((env.BREVO_API_KEY || env.EMAIL_PROVIDER?.trim().toLowerCase() === 'brevo') && !emailProvider()) {
    warnedMisconfigured = true
    console.error('[email] Brevo needs both BREVO_API_KEY and EMAIL_FROM; email is off')
  }
}

export interface MailInput {
  kind: string
  userId: string
  eventId?: string | null
  to: string
  subject: string
  heading: string
  paragraphs: string[]
  cta?: { label: string; url: string }
  /** When set, the email is sent at most once for this key. */
  dedupeKey?: string
}

export type MailStatus = 'sent' | 'skipped' | 'failed' | 'duplicate'

/**
 * Sends a transactional email through Resend or Brevo when one is set up. Otherwise the email is
 * skipped (recorded, never logged with its contents). Never put Secret Santa pairings in emails.
 */
export async function sendMail(db: Db, m: MailInput): Promise<MailStatus> {
  let notificationId: string | null = null
  if (m.dedupeKey) {
    const rows = await db.query<{ id: string }>(
      `insert into notifications (user_id, event_id, kind, status, dedupe_key)
       values ($1, $2, $3, 'pending', $4) on conflict (dedupe_key) do nothing returning id`,
      [m.userId, m.eventId ?? null, m.kind, m.dedupeKey],
    )
    if (!rows.length) return 'duplicate'
    notificationId = rows[0].id
  }

  let status: MailStatus
  const provider = emailProvider()
  if (!provider) {
    status = 'skipped'
    warnIfMisconfigured()
    if (isDev() && process.env.APP_ENV !== 'test') console.info(`[email] not sent (no email provider set up): ${m.kind}`)
  } else {
    try {
      const { url, init } = providerRequest(provider, {
        to: m.to,
        subject: m.subject,
        html: renderHtml(m),
        text: renderText(m),
      })
      const res = await fetch(url, init)
      status = res.ok ? 'sent' : 'failed'
      // Status code only: provider error bodies can echo the recipient's address.
      if (!res.ok) console.error(`[email] ${m.kind} rejected by ${provider} (${res.status})`)
    } catch {
      status = 'failed'
      console.error(`[email] ${m.kind} could not reach ${provider}`)
    }
  }

  if (notificationId) {
    await db.query(`update notifications set status = $2 where id = $1`, [notificationId, status])
  } else {
    await db.query(`insert into notifications (user_id, event_id, kind, status) values ($1, $2, $3, $4)`, [
      m.userId,
      m.eventId ?? null,
      m.kind,
      status,
    ])
  }
  return status
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

function renderHtml(m: MailInput): string {
  const paragraphs = m.paragraphs
    .map((p) => `<p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:#33413a">${esc(p)}</p>`)
    .join('')
  const button = m.cta
    ? `<p style="margin:28px 0 8px"><a href="${esc(m.cta.url)}" style="display:inline-block;background:#1B4D38;color:#FFFDF8;text-decoration:none;font-weight:600;padding:14px 24px;border-radius:999px;font-size:16px">${esc(m.cta.label)}</a></p>
       <p style="margin:16px 0 0;font-size:13px;line-height:1.5;color:#6b766f">Or copy this link: <br><span style="word-break:break-all">${esc(m.cta.url)}</span></p>`
    : ''
  return `<!doctype html><html><body style="margin:0;background:#FBF7EF;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FBF7EF;padding:32px 16px"><tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#FFFDF8;border:1px solid #E7DFCF;border-radius:20px;padding:36px 32px">
      <tr><td>
        <p style="margin:0 0 24px;font-size:13px;letter-spacing:.12em;text-transform:uppercase;color:#A8842F;font-weight:600">Secret Santa</p>
        <h1 style="margin:0 0 20px;font-family:Georgia,'Times New Roman',serif;font-weight:500;font-size:28px;line-height:1.2;color:#14392A">${esc(m.heading)}</h1>
        ${paragraphs}${button}
      </td></tr>
    </table>
    <p style="margin:20px 0 0;font-size:12px;color:#8a938d">You're receiving this because you took part in a Secret Santa exchange.</p>
  </td></tr></table></body></html>`
}

function renderText(m: MailInput): string {
  return [m.heading, '', ...m.paragraphs, '', m.cta ? `${m.cta.label}: ${m.cta.url}` : ''].join('\n').trim()
}
