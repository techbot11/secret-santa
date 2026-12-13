import { describe, expect, it } from 'vitest'
import { decryptRecipient, encryptRecipient, hashToken, newToken, randomCode, recipientTag } from './crypto'

describe('assignment encryption', () => {
  it('round-trips and produces a different ciphertext each time', () => {
    const a = encryptRecipient('recipient-1', 'event:giver')
    const b = encryptRecipient('recipient-1', 'event:giver')
    expect(a).not.toBe(b)
    expect(a).not.toContain('recipient-1')
    expect(decryptRecipient(a, 'event:giver')).toBe('recipient-1')
  })

  it('fails to decrypt when moved to another giver (associated data)', () => {
    const c = encryptRecipient('recipient-1', 'event:giver-a')
    expect(() => decryptRecipient(c, 'event:giver-b')).toThrow()
  })

  it('fails on tampering', () => {
    const c = encryptRecipient('recipient-1', 'x')
    const [iv, tag, body] = c.split('.')
    const flipped = body.slice(0, -2) + (body.endsWith('A') ? 'B' : 'A') + body.slice(-1)
    expect(() => decryptRecipient([iv, tag, flipped].join('.'), 'x')).toThrow()
  })

  it('recipient tags are stable per event and differ across events', () => {
    expect(recipientTag('e1', 'r1')).toBe(recipientTag('e1', 'r1'))
    expect(recipientTag('e1', 'r1')).not.toBe(recipientTag('e2', 'r1'))
  })
})

describe('tokens', () => {
  it('are long, unique and hashed deterministically', () => {
    const t = newToken()
    expect(t.length).toBeGreaterThanOrEqual(43)
    expect(newToken()).not.toBe(t)
    expect(hashToken(t)).toBe(hashToken(t))
    expect(hashToken(t)).not.toContain(t)
  })

  it('random codes use the requested length and alphabet', () => {
    const code = randomCode(10)
    expect(code).toMatch(/^[A-Za-z0-9]{10}$/)
  })
})
