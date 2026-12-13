import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  cleanPath,
  CONSENT_REGIONS,
  getConsent,
  initAnalytics,
  isEuropeanTimeZone,
  needsConsentPrompt,
  resetAnalyticsForTests,
  setConsent,
  trackPageView,
} from './analytics'

describe('cleanPath', () => {
  const cases: [string, string][] = [
    ['/join/AbC123', '/join/[code]'],
    ['/join/AbC123/', '/join/[code]'],
    ['/e/550e8400-e29b-41d4-a716-446655440000/reveal', '/e/[id]/reveal'],
    ['/E/xyz', '/e/[id]'],
    ['/e/xyz/', '/e/[id]'],
    ['/e/x/secret-sub', '/e/[id]/[other]'],
    ['/auth/verify', '/auth/verify'],
    ['/auth/verify?token=abc', '/auth/verify'],
    ['/', '/'],
    ['', '/'],
    ['/new', '/new'],
    ['/events', '/events'],
    ['/signin?next=/e/123', '/signin'],
    ['/unknown/thing', '/[other]'],
    ['/join', '/[other]'],
  ]
  it.each(cases)('%s → %s', (input, expected) => {
    expect(cleanPath(input)).toBe(expected)
  })
})

describe('consent regions', () => {
  it('covers the EU/EEA, UK and Switzerland', () => {
    for (const c of ['DE', 'FR', 'IE', 'NO', 'IS', 'LI', 'GB', 'CH']) expect(CONSENT_REGIONS).toContain(c)
    expect(CONSENT_REGIONS).not.toContain('IN')
    expect(CONSENT_REGIONS).not.toContain('US')
  })
  it('recognises European time zones', () => {
    expect(isEuropeanTimeZone('Europe/Berlin')).toBe(true)
    expect(isEuropeanTimeZone('Atlantic/Reykjavik')).toBe(true)
    expect(isEuropeanTimeZone('Asia/Kolkata')).toBe(false)
    expect(isEuropeanTimeZone('America/New_York')).toBe(false)
    expect(isEuropeanTimeZone(undefined)).toBe(false)
  })
})

// Minimal browser stand-ins: analytics only touches these globals.
function fakeBrowser(href: string, referrer = '') {
  const store = new Map<string, string>()
  const appended: string[] = []
  ;(globalThis as any).window = globalThis
  ;(globalThis as any).location = new URL(href)
  ;(globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  }
  ;(globalThis as any).document = {
    referrer,
    head: { appendChild: (el: { src: string }) => void appended.push(el.src) },
    createElement: () => ({ src: '', async: false }),
  }
  return { store, appended }
}

function dataLayer(): unknown[][] {
  return ((globalThis as any).dataLayer as IArguments[]).map((a) => Array.from(a))
}

describe('initAnalytics and trackPageView', () => {
  beforeEach(() => resetAnalyticsForTests())
  afterEach(() => {
    for (const k of ['window', 'location', 'localStorage', 'document', 'dataLayer', 'gtag']) delete (globalThis as any)[k]
  })

  it('sets consent defaults before anything else and denies ads everywhere', () => {
    const { appended } = fakeBrowser('https://site.test/')
    initAnalytics('G-TEST123')
    const dl = dataLayer()
    expect(dl[0]).toEqual(['consent', 'default', expect.objectContaining({ analytics_storage: 'denied', region: CONSENT_REGIONS })])
    expect(dl[1]).toEqual(['consent', 'default', expect.objectContaining({ analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' })])
    const config = dl.find((c) => c[0] === 'config')!
    expect(config[1]).toBe('G-TEST123')
    expect(config[2]).toMatchObject({ send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false })
    expect(appended[0]).toBe('https://www.googletagmanager.com/gtag/js?id=G-TEST123')
  })

  it('never sends a token from the first page', () => {
    fakeBrowser('https://site.test/auth/verify?token=SECRET123&next=/e/abc')
    initAnalytics('G-TEST123')
    trackPageView('/auth/verify')
    const serialized = JSON.stringify(dataLayer())
    expect(serialized).not.toContain('SECRET123')
    expect(serialized).not.toContain('next=')
    const view = dataLayer().find((c) => c[0] === 'event' && c[1] === 'page_view')!
    expect(view[2]).toMatchObject({ page_location: 'https://site.test/auth/verify', page_title: 'Signing in | Secret Santa' })
  })

  it('cleans invite codes and event IDs, and uses the cleaned previous page as referrer', () => {
    fakeBrowser('https://site.test/join/AbC123', 'https://site.test/somewhere?x=1')
    initAnalytics('G-TEST123')
    trackPageView('/join/AbC123')
    trackPageView('/e/550e8400-e29b-41d4-a716-446655440000/reveal')
    const views = dataLayer().filter((c) => c[0] === 'event' && c[1] === 'page_view').map((c) => c[2] as Record<string, string>)
    expect(views[0]).toMatchObject({ page_location: 'https://site.test/join/[code]', page_referrer: 'https://site.test/[other]' })
    expect(views[1]).toMatchObject({ page_location: 'https://site.test/e/[id]/reveal', page_referrer: 'https://site.test/join/[code]' })
    expect(JSON.stringify(dataLayer())).not.toMatch(/AbC123|550e8400/)
  })

  it('sets the cleaned page as the default for every hit before each page view', () => {
    fakeBrowser('https://site.test/e/550e8400-e29b-41d4-a716-446655440000/participants')
    initAnalytics('G-TEST123')
    trackPageView('/e/550e8400-e29b-41d4-a716-446655440000/participants')
    const dl = dataLayer()
    const viewAt = dl.findIndex((c) => c[0] === 'event' && c[1] === 'page_view')
    const set = dl[viewAt - 1]
    expect(set[0]).toBe('set')
    expect(set[1]).toEqual({
      page_location: 'https://site.test/e/[id]/participants',
      page_title: 'Participants | Secret Santa',
      page_referrer: expect.any(String),
    })
  })

  it('cleans a same-site referrer instead of sending it empty', () => {
    fakeBrowser('https://site.test/e/aaa/reveal', 'https://site.test/e/550e8400-e29b-41d4-a716-446655440000/participants')
    initAnalytics('G-TEST123')
    trackPageView('/e/aaa/reveal')
    const view = dataLayer().find((c) => c[0] === 'event')!
    expect((view[2] as Record<string, string>).page_referrer).toBe('https://site.test/e/[id]/participants')
    expect(JSON.stringify(dataLayer())).not.toContain('550e8400')
  })

  it('keeps an outside referrer origin only', () => {
    fakeBrowser('https://site.test/', 'https://www.google.com/search?q=secret+santa')
    initAnalytics('G-TEST123')
    trackPageView('/')
    const view = dataLayer().find((c) => c[0] === 'event')!
    expect((view[2] as Record<string, string>).page_referrer).toBe('https://www.google.com/')
  })

  it('counts a repeated render of the same page once, but different events separately', () => {
    fakeBrowser('https://site.test/e/aaa')
    initAnalytics('G-TEST123')
    trackPageView('/e/aaa')
    trackPageView('/e/aaa')
    trackPageView('/e/bbb')
    const views = dataLayer().filter((c) => c[0] === 'event' && c[1] === 'page_view')
    expect(views).toHaveLength(2)
  })

  it('does nothing before it is initialised', () => {
    fakeBrowser('https://site.test/')
    trackPageView('/')
    expect((globalThis as any).dataLayer).toBeUndefined()
  })

  it('applies a stored choice on load and remembers new choices', () => {
    const { store } = fakeBrowser('https://site.test/')
    store.set('ss_analytics_consent', 'denied')
    initAnalytics('G-TEST123')
    expect(dataLayer()[2]).toEqual(['consent', 'update', { analytics_storage: 'denied' }])
    expect(getConsent()).toBe('denied')
    setConsent('granted')
    expect(getConsent()).toBe('granted')
    expect(dataLayer().at(-1)).toEqual(['consent', 'update', { analytics_storage: 'granted' }])
  })

  it('asks only European visitors who have not chosen yet', () => {
    const { store } = fakeBrowser('https://site.test/')
    expect(needsConsentPrompt('Europe/Paris')).toBe(true)
    expect(needsConsentPrompt('Asia/Kolkata')).toBe(false)
    store.set('ss_analytics_consent', 'granted')
    expect(needsConsentPrompt('Europe/Paris')).toBe(false)
  })
})
