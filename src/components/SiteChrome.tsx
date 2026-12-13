import { useEffect, useState } from 'react'
import { useLocation } from 'react-router'
import { cleanPath, initAnalytics, needsConsentPrompt, setConsent, trackPageView } from '../lib/analytics'
import { metaFor } from '../lib/seo'
import { Button } from './ui'

const GA_ID = (import.meta.env.VITE_GA_MEASUREMENT_ID as string | undefined)?.trim() || undefined
const SITE_URL = (import.meta.env.VITE_SITE_URL as string | undefined) ?? ''

function setNamedMeta(name: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)
  if (!el) {
    el = document.createElement('meta')
    el.name = name
    document.head.appendChild(el)
  }
  el.content = content
}

function setCanonical(href: string | null) {
  let el = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  if (!href) return el?.remove()
  if (!el) {
    el = document.createElement('link')
    el.rel = 'canonical'
    document.head.appendChild(el)
  }
  el.href = href
}

/**
 * Per-page housekeeping: scroll to top, title/description/robots/canonical, an analytics page view
 * with a cleaned address, and the consent bar for European visitors.
 */
export function SiteChrome() {
  const { pathname } = useLocation()
  const [askConsent, setAskConsent] = useState(false)

  // Declared first so analytics is ready before the first page view below.
  useEffect(() => {
    if (!GA_ID) return
    initAnalytics(GA_ID)
    setAskConsent(needsConsentPrompt())
  }, [])

  useEffect(() => {
    window.scrollTo(0, 0)
    const clean = cleanPath(pathname)
    const meta = metaFor(clean)
    document.title = meta.title
    setNamedMeta('description', meta.description)
    setNamedMeta('robots', meta.index ? 'index, follow' : 'noindex, nofollow')
    setCanonical(meta.index && SITE_URL ? `${SITE_URL}${clean}` : null)
    trackPageView(pathname)
  }, [pathname])

  if (!askConsent) return null
  const choose = (value: 'granted' | 'denied') => {
    setConsent(value)
    setAskConsent(false)
  }
  return (
    <div
      role="region"
      aria-label="Analytics consent"
      className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-md rounded-2xl border border-pine-700/15 bg-card p-4 shadow-[0_12px_32px_-12px_rgb(20_57_42/0.35)] sm:bottom-5"
    >
      <p className="text-[0.95rem] leading-snug text-ink">
        We’d like to count visits with Google Analytics. It sets a cookie and never sees your events or matches.
      </p>
      <div className="mt-3 flex gap-2">
        <Button size="sm" onClick={() => choose('granted')}>
          Allow
        </Button>
        <Button size="sm" variant="ghost" onClick={() => choose('denied')}>
          No thanks
        </Button>
      </div>
    </div>
  )
}
