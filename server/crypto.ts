import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt } from 'node:crypto'
import { isDev } from './http'

function secret(): string {
  const s = process.env.ASSIGNMENT_SECRET
  if (s) return s
  if (isDev()) return 'development-only-assignment-secret-do-not-use-in-production'
  throw new Error('ASSIGNMENT_SECRET is not configured')
}

const sha256 = (input: string) => createHash('sha256').update(input).digest()
const encryptionKey = () => sha256(`enc:${secret()}`)
const tagKey = () => sha256(`tag:${secret()}`)

/** AES-256-GCM. `aad` binds the ciphertext to its row (event + giver) so it can't be moved. */
export function encryptRecipient(recipientId: string, aad: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv)
  cipher.setAAD(Buffer.from(aad))
  const body = Buffer.concat([cipher.update(recipientId, 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), body].map((b) => b.toString('base64url')).join('.')
}

export function decryptRecipient(payload: string, aad: string): string {
  const [iv, tag, body] = payload.split('.').map((p) => Buffer.from(p, 'base64url'))
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), iv)
  decipher.setAAD(Buffer.from(aad))
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8')
}

/** Keyed, non-reversible tag used for the database's "receives exactly once" constraint. */
export function recipientTag(eventId: string, recipientId: string): string {
  return createHmac('sha256', tagKey()).update(`${eventId}:${recipientId}`).digest('base64url')
}

export const assignmentAad = (eventId: string, giverId: string) => `${eventId}:${giverId}`

export function newToken(): string {
  return randomBytes(32).toString('base64url')
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
export function randomCode(length: number): string {
  let out = ''
  for (let i = 0; i < length; i++) out += ALPHABET[randomInt(ALPHABET.length)]
  return out
}
