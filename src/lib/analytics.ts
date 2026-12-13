// Google Analytics 4 with cleaned page addresses and Consent Mode v2.
// Nothing sent to Google may contain a sign-in token, invite code, event ID or event name: every
// page view carries a cleaned path (see cleanPath) and a fixed title from PAGE_META.

import { metaFor } from './seo'

/** EU/EEA, UK and Switzerland: analytics cookies wait for consent here. */
export const CONSENT_REGIONS = [
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU',
  'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'IS', 'LI', 'NO', 'GB', 'CH',
]

const CONSENT_KEY = 'ss_analytics_consent'
const EVENT_SUBPAGES = new Set(['edit', 'participants', 'reveal', 'recipient', 'wishlist'])
const SIMPLE_PAGES = new Set(['new', 'events', 'me', 'signin'])

/** Maps a real path to a safe one: `/join/AbC123?x` → `/join/[code]`, `/e/<uuid>/reveal` → `/e/[id]/reveal`. */
export function cleanPath(pathname: string): string {
  const segments = pathname.split(/[?#]/)[0].split('/').filter(Boolean)
  if (segments.length === 0) return '/'
  const [first, second, third, ...rest] = segments
  const head = first.toLowerCase()
  if (segments.length === 1 && SIMPLE_PAGES.has(head)) return `/${head}`
  if (head === 'auth' && segments.length === 2 && second.toLowerCase() === 'verify') return '/auth/verify'
  if (head === 'join' && segments.length === 2) return '/join/[code]'
  if (head === 'e' && second) {
    if (!third) return '/e/[id]'
    const sub = third.toLowerCase()
    return rest.length === 0 && EVENT_SUBPAGES.has(sub) ? `/e/[id]/${sub}` : '/e/[id]/[other]'
  }
  return '/[other]'
}

const EUROPEAN_ATLANTIC = new Set(['Atlantic/Reykjavik', 'Atlantic/Canary', 'Atlantic/Madeira', 'Atlantic/Azores', 'Atlantic/Faroe'])

export function isEuropeanTimeZone(tz: string | undefined): boolean {
  if (!tz) return false
  return tz.startsWith('Europe/') || EUROPEAN_ATLANTIC.has(tz) || tz === 'Arctic/Longyearbyen'
}

type Consent = 'granted' | 'denied'
type Gtag = (...args: unknown[]) => void

let gtag: Gtag | null = null
let previousUrl: string | null = null
let previousPathname: string | null = null

export function getConsent(): Consent | null {
  try {
    const v = localStorage.getItem(CONSENT_KEY)
    return v === 'granted' || v === 'denied' ? v : null
  } catch {
    return null
  }
}

export function setConsent(value: Consent): void {
  try {
    localStorage.setItem(CONSENT_KEY, value)
  } catch {
    // Private mode: the choice lasts for this page only.
  }
  gtag?.('consent', 'update', { analytics_storage: value })
}

/** The bar shows for visitors in a European time zone who haven't chosen yet. */
export function needsConsentPrompt(tz = currentTimeZone()): boolean {
  return isEuropeanTimeZone(tz) && getConsent() === null
}

function currentTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone
  } catch {
    return undefined
  }
}

const cleanUrl = (pathname: string) => `${location.origin}${cleanPath(pathname)}`

export function initAnalytics(measurementId: string): void {
  if (gtag) return
  const w = window as unknown as { dataLayer: unknown[]; gtag: Gtag }
  w.dataLayer = w.dataLayer || []
  // gtag.js expects the arguments object itself, not an array.
  w.gtag = function () {
    // eslint-disable-next-line prefer-rest-params
    w.dataLayer.push(arguments)
  }
  gtag = w.gtag

  const ads = { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' }
  gtag('consent', 'default', { analytics_storage: 'denied', ...ads, region: CONSENT_REGIONS, wait_for_update: 500 })
  gtag('consent', 'default', { analytics_storage: 'granted', ...ads })
  const stored = getConsent()
  if (stored) gtag('consent', 'update', { analytics_storage: stored })
  gtag('js', new Date())
  gtag('config', measurementId, {
    send_page_view: false,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    page_location: cleanUrl(location.pathname),
  })

  const script = document.createElement('script') as HTMLScriptElement
  script.async = true
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`
  document.head.appendChild(script)
}

/** Sends one page view with a cleaned address, a fixed title and a cleaned referrer. */
export function trackPageView(pathname: string): void {
  // The raw path (never sent) tells a re-render of the same page apart from a new one.
  if (!gtag || pathname === previousPathname) return
  previousPathname = pathname
  const clean = cleanPath(pathname)
  const url = `${location.origin}${clean}`
  let referrer = previousUrl ?? ''
  if (previousUrl === null && document.referrer) {
    try {
      const ref = new URL(document.referrer)
      // Same site: a cleaned path, never empty (gtag would fall back to the raw document.referrer).
      referrer = ref.origin === location.origin ? `${location.origin}${cleanPath(ref.pathname)}` : `${ref.origin}/`
    } catch {
      referrer = ''
    }
  }
  const page = { page_location: url, page_title: metaFor(clean).title, page_referrer: referrer }
  // Defaults for every later hit too (engagement, scrolls), so none falls back to document.location.
  gtag('set', page)
  gtag('event', 'page_view', page)
  previousUrl = url
}

export function resetAnalyticsForTests(): void {
  gtag = null
  previousUrl = null
  previousPathname = null
}
