// Search and sharing metadata. Pure functions: used by the build (robots, sitemap, JSON-LD) and the
// client (per-page titles). Private pages are never indexed and their titles never name an event.

export const FALLBACK_SITE_URL = 'https://as-secret-santa.netlify.app'
export const SITE_NAME = 'Secret Santa'

/** The canonical origin: an explicit VITE_SITE_URL, else Netlify's primary URL at build time. */
export function siteUrlFromEnv(env: Record<string, string | undefined>): string {
  const raw = env.VITE_SITE_URL?.trim() || env.URL?.trim() || FALLBACK_SITE_URL
  return raw.replace(/\/+$/, '')
}

/** Paths that must stay out of search: they hold invites, events and accounts. */
export const PRIVATE_PATHS = ['/join/', '/e/', '/events', '/me', '/signin', '/auth/']
export const PUBLIC_PATHS = ['/', '/new']

/**
 * Private pages are NOT disallowed here on purpose: crawlers must be able to fetch them to see their
 * `X-Robots-Tag: noindex` header (netlify.toml). A Disallow would let a bare invite URL be listed.
 */
export function buildRobots(siteUrl: string): string {
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    '',
    `Sitemap: ${siteUrl}/sitemap.xml`,
    '',
  ].join('\n')
}

export function buildSitemap(siteUrl: string, paths: string[], lastmod: string): string {
  const urls = paths
    .map((p) => `  <url>\n    <loc>${siteUrl}${p}</loc>\n    <lastmod>${lastmod}</lastmod>\n  </url>`)
    .join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`
}

export const HOME_TITLE = 'Free Secret Santa Generator — Draw Names Online | Secret Santa'
export const HOME_DESCRIPTION =
  'Organise a Secret Santa in minutes. Invite friends, family or coworkers with one link, draw names online, share wishlists and keep every match secret — even from the organizer. Free, no passwords.'

export function buildJsonLd(siteUrl: string, faq: { q: string; a: string }[]): object[] {
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: SITE_NAME,
      url: `${siteUrl}/`,
      description: HOME_DESCRIPTION,
      applicationCategory: 'LifestyleApplication',
      operatingSystem: 'Any',
      browserRequirements: 'Requires JavaScript',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: faq.map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a },
      })),
    },
  ]
}

export interface PageMeta {
  title: string
  description: string
  index: boolean
}

const privatePage = (label: string): PageMeta => ({
  title: `${label} | ${SITE_NAME}`,
  description: HOME_DESCRIPTION,
  index: false,
})

/** Keyed by cleaned path (see cleanPath in analytics.ts). */
export const PAGE_META: Record<string, PageMeta> = {
  '/': { title: HOME_TITLE, description: HOME_DESCRIPTION, index: true },
  '/new': {
    title: 'Create a Secret Santa Exchange — Free | Secret Santa',
    description:
      'Set a budget and date, get an invite link to share on WhatsApp or email, and let the app draw names fairly. Exclusions for couples, wishlists and reminders included.',
    index: true,
  },
  '/join/[code]': privatePage('You’re invited'),
  '/signin': privatePage('Sign in'),
  '/auth/verify': privatePage('Signing in'),
  '/events': privatePage('My exchanges'),
  '/me': privatePage('Profile'),
  '/e/[id]': privatePage('Exchange'),
  '/e/[id]/edit': privatePage('Edit exchange'),
  '/e/[id]/participants': privatePage('Participants'),
  '/e/[id]/reveal': privatePage('Open your gift'),
  '/e/[id]/recipient': privatePage('Your person'),
  '/e/[id]/wishlist': privatePage('Your wishlist'),
}

export function metaFor(cleanedPath: string): PageMeta {
  return PAGE_META[cleanedPath] ?? privatePage('Page not found')
}

const escAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/**
 * A prerendered public page: its own title, description, canonical and og:url, its markup in #root
 * and (optionally) JSON-LD. `template` is the built dist/index.html.
 */
export function renderPageHtml(
  template: string,
  page: { siteUrl: string; path: string; markup: string; jsonLd: object[] | null },
): string {
  const meta = metaFor(page.path)
  const url = `${page.siteUrl}${page.path}`
  let html = template
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${escAttr(meta.title)}</title>`)
    .replace(/<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="${escAttr(meta.description)}" />`)
    .replace(/<link rel="canonical" href="[^"]*" \/>/, `<link rel="canonical" href="${url}" />`)
    .replace(/<meta property="og:url" content="[^"]*" \/>/, `<meta property="og:url" content="${url}" />`)
    .replace('<div id="root"></div>', `<div id="root">${page.markup}</div>`)
  if (page.jsonLd) {
    const json = JSON.stringify(page.jsonLd).replace(/</g, '\\u003c')
    html = html.replace('</head>', `  <script type="application/ld+json">${json}</script>\n  </head>`)
  }
  return html
}

/**
 * The shell every other address gets (invites, events, unknown paths): no prerendered content, so
 * nothing flashes before the app loads, and no canonical or robots claim (the app and the
 * X-Robots-Tag headers set those).
 */
export function appShellHtml(template: string): string {
  return template
    .replace(/\s*<link rel="canonical" href="[^"]*" \/>/, '')
    .replace(/\s*<meta name="robots" content="[^"]*" \/>/, '')
}
