import { describe, expect, it } from 'vitest'
import { buildJsonLd, buildRobots, buildSitemap, FALLBACK_SITE_URL, metaFor, siteUrlFromEnv } from './seo'

const faq = [
  { q: 'Is it free?', a: 'Yes.' },
  { q: 'Can the organizer see who got whom?', a: 'No.' },
]

describe('siteUrlFromEnv', () => {
  it('uses Netlify URL without a trailing slash', () => {
    expect(siteUrlFromEnv({ URL: 'https://x.dev/' })).toBe('https://x.dev')
  })
  it('prefers an explicit VITE_SITE_URL', () => {
    expect(siteUrlFromEnv({ VITE_SITE_URL: 'https://santa.example.in', URL: 'https://x.dev' })).toBe('https://santa.example.in')
  })
  it('falls back to the netlify.app address', () => {
    expect(siteUrlFromEnv({})).toBe(FALLBACK_SITE_URL)
    expect(FALLBACK_SITE_URL).toBe('https://as-secret-santa.netlify.app')
  })
})

describe('buildRobots', () => {
  const robots = buildRobots('https://x.dev')
  it('lets crawlers reach private pages so they can read the noindex header', () => {
    // A Disallow would hide the noindex header and let a bare invite URL be listed in results.
    for (const p of ['/join/', '/e/', '/events', '/me', '/signin', '/auth/']) expect(robots).not.toContain(`Disallow: ${p}`)
  })
  it('keeps the API out of crawls', () => {
    expect(robots).toContain('Disallow: /api/')
  })
  it('points to the sitemap', () => {
    expect(robots).toContain('Sitemap: https://x.dev/sitemap.xml')
  })
})

describe('buildSitemap', () => {
  it('lists the public pages with absolute URLs', () => {
    const xml = buildSitemap('https://x.dev', ['/', '/new'], '2026-12-13')
    expect(xml).toContain('<loc>https://x.dev/</loc>')
    expect(xml).toContain('<loc>https://x.dev/new</loc>')
    expect(xml).toContain('<lastmod>2026-12-13</lastmod>')
    expect(xml.startsWith('<?xml')).toBe(true)
  })
})

describe('buildJsonLd', () => {
  const ld = buildJsonLd('https://x.dev', faq) as Array<Record<string, any>>
  it('describes a free web app', () => {
    const app = ld.find((x) => x['@type'] === 'WebApplication')!
    expect(app.url).toBe('https://x.dev/')
    expect(app.offers.price).toBe('0')
  })
  it('includes every FAQ entry', () => {
    const page = ld.find((x) => x['@type'] === 'FAQPage')!
    expect(page.mainEntity).toHaveLength(faq.length)
    expect(page.mainEntity[1]).toEqual({
      '@type': 'Question',
      name: 'Can the organizer see who got whom?',
      acceptedAnswer: { '@type': 'Answer', text: 'No.' },
    })
  })
})

describe('metaFor', () => {
  it('indexes the public pages', () => {
    expect(metaFor('/').index).toBe(true)
    expect(metaFor('/new').index).toBe(true)
  })
  it('keeps private pages out of search', () => {
    for (const p of ['/e/[id]', '/e/[id]/reveal', '/join/[code]', '/events', '/me', '/signin', '/auth/verify', '/[other]'])
      expect(metaFor(p).index).toBe(false)
  })
  it('never puts event details in titles', () => {
    expect(metaFor('/e/[id]/recipient').title).not.toMatch(/\[id\]/)
  })
})

describe('page HTML builders', () => {
  const template = `<html><head>
    <title>Old title</title>
    <meta name="description" content="Old description" />
    <meta name="robots" content="index, follow" />
    <link rel="canonical" href="https://x.dev/" />
    <meta property="og:url" content="https://x.dev/" />
  </head><body><div id="root"></div></body></html>`

  it('builds a prerendered page with its own title, description, canonical and content', async () => {
    const { renderPageHtml } = await import('./seo')
    const html = renderPageHtml(template, { siteUrl: 'https://x.dev', path: '/new', markup: '<h1>Create</h1>', jsonLd: null })
    expect(html).toContain(`<title>${metaFor('/new').title}</title>`)
    expect(html).toContain(`<meta name="description" content="${metaFor('/new').description}" />`)
    expect(html).toContain('<link rel="canonical" href="https://x.dev/new" />')
    expect(html).toContain('<meta property="og:url" content="https://x.dev/new" />')
    expect(html).toContain('<div id="root"><h1>Create</h1></div>')
    expect(html).not.toContain('Old title')
    expect(html).not.toContain('application/ld+json')
  })

  it('adds structured data when given, escaping angle brackets', async () => {
    const { renderPageHtml } = await import('./seo')
    const html = renderPageHtml(template, { siteUrl: 'https://x.dev', path: '/', markup: '', jsonLd: [{ a: '</script>' }] })
    expect(html).toContain('<script type="application/ld+json">[{"a":"\\u003c/script>"}]</script>')
  })

  it('builds an empty app shell with no canonical or robots claim', async () => {
    const { appShellHtml } = await import('./seo')
    const html = appShellHtml(template)
    expect(html).toContain('<div id="root"></div>')
    expect(html).not.toContain('rel="canonical"')
    expect(html).not.toContain('name="robots"')
  })
})
