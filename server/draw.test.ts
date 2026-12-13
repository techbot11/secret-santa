import { describe, expect, it } from 'vitest'
import { drawAssignments, isValidAssignment, type Exclusion } from './draw'

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`)

/** Deterministic PRNG (mulberry32) so property runs are reproducible. */
function seeded(seed: number) {
  let a = seed >>> 0
  return (n: number) => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    const r = ((t ^ (t >>> 14)) >>> 0) / 4294967296
    return Math.floor(r * n)
  }
}

describe('drawAssignments', () => {
  it('never assigns anyone to themselves and forms a perfect matching (500 random groups)', () => {
    for (let run = 0; run < 500; run++) {
      const rand = seeded(run + 1)
      const group = ids(3 + (run % 28))
      const result = drawAssignments(group, [], rand)
      expect(result.ok).toBe(true)
      if (!result.ok) continue
      for (const giver of group) expect(result.pairs.get(giver)).not.toBe(giver)
      expect(new Set(result.pairs.keys()).size).toBe(group.length)
      expect(new Set(result.pairs.values()).size).toBe(group.length)
      expect(isValidAssignment(group, [], result.pairs)).toBe(true)
    }
  })

  it('respects exclusions across many random constraint sets', () => {
    for (let run = 0; run < 300; run++) {
      const rand = seeded(1000 + run)
      const group = ids(4 + (run % 12))
      const exclusions: Exclusion[] = []
      // Couples: p0<->p1, p2<->p3, ...
      for (let i = 0; i + 1 < group.length; i += 2) {
        exclusions.push([group[i], group[i + 1]], [group[i + 1], group[i]])
      }
      const result = drawAssignments(group, exclusions, rand)
      expect(result.ok).toBe(true)
      if (!result.ok) continue
      for (const [g, r] of exclusions) expect(result.pairs.get(g)).not.toBe(r)
      expect(isValidAssignment(group, exclusions, result.pairs)).toBe(true)
    }
  })

  it('finds the only valid assignment when constraints are very tight', () => {
    // 4 people, everyone excluded except a single cycle p0->p1->p2->p3->p0
    const group = ids(4)
    const allowed = new Set(['p0>p1', 'p1>p2', 'p2>p3', 'p3>p0'])
    const exclusions: Exclusion[] = []
    for (const g of group) for (const r of group) if (g !== r && !allowed.has(`${g}>${r}`)) exclusions.push([g, r])
    for (let run = 0; run < 20; run++) {
      const result = drawAssignments(group, exclusions, seeded(run + 7))
      expect(result.ok).toBe(true)
      if (result.ok) expect([...result.pairs].map(([g, r]) => `${g}>${r}`).sort()).toEqual([...allowed].sort())
    }
  })

  it('reports the participant who cannot give to anyone', () => {
    const result = drawAssignments(['a', 'b', 'c'], [['a', 'b'], ['a', 'c']])
    expect(result).toEqual({ ok: false, reason: 'blocked_giver', stuck: ['a'] })
  })

  it('reports the participant nobody can give to', () => {
    const result = drawAssignments(['a', 'b', 'c'], [['b', 'a'], ['c', 'a']])
    expect(result).toEqual({ ok: false, reason: 'blocked_recipient', stuck: ['a'] })
  })

  it('reports impossible draws that pass the simple checks', () => {
    // a,b both may only give to c -> Hall's condition fails
    const result = drawAssignments(['a', 'b', 'c', 'd'], [['a', 'b'], ['a', 'd'], ['b', 'a'], ['b', 'd']])
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.reason).toBe('impossible')
  })

  it('rejects groups that are too small', () => {
    expect(drawAssignments(['a'], [])).toEqual({ ok: false, reason: 'too_few', stuck: [] })
  })

  it('produces varied results (randomness)', () => {
    const group = ids(6)
    const seen = new Set<string>()
    for (let i = 0; i < 50; i++) {
      const r = drawAssignments(group, [])
      if (r.ok) seen.add(group.map((g) => r.pairs.get(g)).join(','))
    }
    expect(seen.size).toBeGreaterThan(10)
  })
})

describe('isValidAssignment', () => {
  it('rejects self-assignment, duplicates, missing givers and exclusions', () => {
    const g = ['a', 'b', 'c']
    expect(isValidAssignment(g, [], new Map([['a', 'b'], ['b', 'c'], ['c', 'a']]))).toBe(true)
    expect(isValidAssignment(g, [], new Map([['a', 'a'], ['b', 'c'], ['c', 'b']]))).toBe(false)
    expect(isValidAssignment(g, [], new Map([['a', 'b'], ['b', 'a'], ['c', 'a']]))).toBe(false)
    expect(isValidAssignment(g, [], new Map([['a', 'b'], ['b', 'c']]))).toBe(false)
    expect(isValidAssignment(g, [['a', 'b']], new Map([['a', 'b'], ['b', 'c'], ['c', 'a']]))).toBe(false)
    expect(isValidAssignment(g, [], new Map([['a', 'b'], ['b', 'c'], ['c', 'x']]))).toBe(false)
  })
})
