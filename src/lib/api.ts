import { useCallback, useEffect, useRef, useState } from 'react'

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public data: Record<string, any> | null = null,
  ) {
    super(message)
  }
  get fields(): Record<string, string> {
    return (this.data?.fields as Record<string, string>) ?? {}
  }
  get code(): string | undefined {
    return this.data?.code as string | undefined
  }
}

export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const hasBody = opts.body !== undefined
  let res: Response
  try {
    res = await fetch(`/api${path}`, {
      method: opts.method ?? (hasBody ? 'POST' : 'GET'),
      headers: hasBody ? { 'content-type': 'application/json' } : undefined,
      body: hasBody ? JSON.stringify(opts.body) : undefined,
      credentials: 'same-origin',
    })
  } catch {
    throw new ApiError(0, 'You seem to be offline. Check your connection and try again.')
  }
  const text = await res.text()
  let data: any = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    /* non-JSON error page */
  }
  if (!res.ok) {
    const message = data?.error ?? (res.status >= 500 ? 'Something went wrong on our side. Please try again.' : 'That didn’t work. Please try again.')
    throw new ApiError(res.status, message, data)
  }
  return data as T
}

/** Loads `path` (or nothing when null) and exposes loading/error/reload. */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | undefined>(undefined)
  const [error, setError] = useState<ApiError | undefined>(undefined)
  const [loading, setLoading] = useState(Boolean(path))
  const latest = useRef(0)

  const load = useCallback(async () => {
    if (!path) return
    const id = ++latest.current
    setLoading(true)
    try {
      const result = await api<T>(path)
      if (id === latest.current) {
        setData(result)
        setError(undefined)
      }
    } catch (err) {
      if (id === latest.current) setError(err instanceof ApiError ? err : new ApiError(0, 'Something went wrong.'))
    } finally {
      if (id === latest.current) setLoading(false)
    }
  }, [path])

  useEffect(() => {
    void load()
  }, [load])

  return { data, error, loading, reload: load, setData }
}

/* ------------------------------------------------------------------ types */

export interface EventView {
  id: string
  name: string
  description: string
  organizerName: string
  exchangeDate: string
  joinDeadline: string
  timezone: string
  currency: string
  budget: number
  budgetMin: number | null
  budgetMax: number | null
  location: string | null
  rules: string | null
  welcomeMessage: string | null
  status: 'open' | 'drawn'
  drawnAt: string | null
  joinOpen: boolean
  exchangePassed: boolean
  inviteCode?: string
}

export interface Participant {
  id: string
  name: string
  avatar: string | null
  joinedAt: string
  isMe: boolean
  hasWishlist: boolean
  email?: string
}

export interface EventDetail {
  event: EventView
  role: { isOrganizer: boolean; isParticipant: boolean; participantId: string | null; name: string }
  participants: Participant[]
  exclusions: { id: string; giverId: string; excludedId: string }[] | null
  announcements: { id: string; body: string; createdAt: string }[]
  draw: { status: 'open' | 'drawn'; drawnAt: string | null; total: number; opened: number | null }
  myAssignment: { opened: boolean } | null
}

export interface EventSummary {
  id: string
  name: string
  exchangeDate: string
  status: 'open' | 'drawn'
  isOrganizer: boolean
  isParticipant: boolean
  participantCount: number
}

export interface Me {
  user: { id: string; name: string; email: string; verified: boolean } | null
  emailEnabled: boolean
  events?: EventSummary[]
}

export interface WishlistProfile {
  interests: string | null
  colors: string | null
  sizes: string | null
  dislikes: string | null
  notes: string | null
}

export interface WishlistItem {
  id: string
  title: string
  url: string | null
  description: string | null
  price: string | null
}

export interface WishlistData {
  wishlist: WishlistProfile
  items: WishlistItem[]
}

export interface Assignment extends WishlistData {
  recipient: { id: string; name: string; avatar: string | null }
  openedAt: string | null
  event: {
    name: string
    currency: string
    budget: number
    budgetMin: number | null
    budgetMax: number | null
    exchangeDate: string
    location: string | null
  }
}

export interface InvitePreview {
  event: EventView
  participantCount: number
  viewer: { signedIn: boolean; name: string | null; isParticipant: boolean; isOrganizer: boolean }
}

/* ------------------------------------------------------------- formatting */

export function formatMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 0 }).format(amount)
  } catch {
    return `${currency} ${amount}`
  }
}

export function formatBudget(e: { budget: number; budgetMin: number | null; budgetMax: number | null; currency: string }): string {
  if (e.budgetMin && e.budgetMax) return `${formatMoney(e.budgetMin, e.currency)} – ${formatMoney(e.budgetMax, e.currency)}`
  if (e.budgetMax) return `Up to ${formatMoney(e.budgetMax, e.currency)}`
  return `Around ${formatMoney(e.budget, e.currency)}`
}

export function parseLocalDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function formatDate(iso: string, opts: { weekday?: boolean; year?: boolean } = {}): string {
  return parseLocalDate(iso).toLocaleDateString(undefined, {
    weekday: opts.weekday ? 'long' : undefined,
    day: 'numeric',
    month: 'long',
    year: opts.year ? 'numeric' : undefined,
  })
}

export function daysUntil(iso: string): number {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return Math.round((parseLocalDate(iso).getTime() - today.getTime()) / 86_400_000)
}

export function relativeDay(iso: string): string {
  const d = daysUntil(iso)
  if (d === 0) return 'today'
  if (d === 1) return 'tomorrow'
  if (d === -1) return 'yesterday'
  if (d > 1) return `in ${d} days`
  return `${-d} days ago`
}

export const inviteUrl = (code: string) => `${window.location.origin}/join/${code}`

export function isoDateFromNow(days: number): string {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name
}

export function possessive(name: string): string {
  return name.endsWith('s') ? `${name}’` : `${name}’s`
}
