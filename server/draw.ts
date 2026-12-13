import { randomInt } from 'node:crypto'

/** [giver, recipient]: the giver must not be assigned this recipient. */
export type Exclusion = [string, string]
/** Returns a uniformly random integer in [0, n). */
export type Rand = (n: number) => number

export type DrawResult =
  | { ok: true; pairs: Map<string, string> }
  | { ok: false; reason: 'too_few' | 'blocked_giver' | 'blocked_recipient' | 'impossible'; stuck: string[] }

const cryptoRand: Rand = (n) => randomInt(n)
const REJECTION_ATTEMPTS = 2000
const SEARCH_NODE_LIMIT = 200_000

function shuffle<T>(items: readonly T[], rand: Rand): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = rand(i + 1)
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/**
 * Assigns every participant exactly one recipient such that nobody gets themselves,
 * everybody receives exactly once, and no exclusion is violated.
 *
 * Strategy: rejection sampling over uniformly random permutations (unbiased, fast for normal
 * groups), then a randomized most-constrained-first backtracking search for tight constraint sets.
 * Returns a diagnostic instead of a partial or invalid assignment.
 */
export function drawAssignments(ids: string[], exclusions: Exclusion[], rand: Rand = cryptoRand): DrawResult {
  if (new Set(ids).size !== ids.length) throw new Error('drawAssignments: duplicate participant ids')
  if (ids.length < 2) return { ok: false, reason: 'too_few', stuck: [] }

  const blocked = new Map<string, Set<string>>(ids.map((id) => [id, new Set([id])]))
  for (const [giver, recipient] of exclusions) blocked.get(giver)?.add(recipient)
  const canGive = (g: string, r: string) => !blocked.get(g)!.has(r)
  const options = new Map(ids.map((g) => [g, ids.filter((r) => canGive(g, r))]))

  const cannotGive = ids.filter((g) => options.get(g)!.length === 0)
  if (cannotGive.length) return { ok: false, reason: 'blocked_giver', stuck: cannotGive }
  const cannotReceive = ids.filter((r) => !ids.some((g) => canGive(g, r)))
  if (cannotReceive.length) return { ok: false, reason: 'blocked_recipient', stuck: cannotReceive }

  for (let attempt = 0; attempt < REJECTION_ATTEMPTS; attempt++) {
    const perm = shuffle(ids, rand)
    if (ids.every((g, i) => canGive(g, perm[i]))) {
      return { ok: true, pairs: new Map(ids.map((g, i) => [g, perm[i]])) }
    }
  }

  const pairs = new Map<string, string>()
  const taken = new Set<string>()
  let nodes = 0
  const solve = (): boolean => {
    if (pairs.size === ids.length) return true
    if (++nodes > SEARCH_NODE_LIMIT) return false
    let giver: string | null = null
    let choices: string[] = []
    for (const g of shuffle(ids, rand)) {
      if (pairs.has(g)) continue
      const open = options.get(g)!.filter((r) => !taken.has(r))
      if (open.length === 0) return false
      if (giver === null || open.length < choices.length) {
        giver = g
        choices = open
      }
    }
    for (const r of shuffle(choices, rand)) {
      pairs.set(giver!, r)
      taken.add(r)
      if (solve()) return true
      pairs.delete(giver!)
      taken.delete(r)
    }
    return false
  }

  if (solve()) return { ok: true, pairs }
  return { ok: false, reason: 'impossible', stuck: [] }
}

/** Independent check run before any draw is committed. */
export function isValidAssignment(ids: string[], exclusions: Exclusion[], pairs: Map<string, string>): boolean {
  const idSet = new Set(ids)
  if (pairs.size !== ids.length) return false
  const excluded = new Set(exclusions.map(([g, r]) => `${g}\u0000${r}`))
  const recipients = new Set<string>()
  for (const giver of ids) {
    const recipient = pairs.get(giver)
    if (recipient === undefined || !idSet.has(recipient) || recipient === giver) return false
    if (excluded.has(`${giver}\u0000${recipient}`)) return false
    recipients.add(recipient)
  }
  return recipients.size === ids.length
}
