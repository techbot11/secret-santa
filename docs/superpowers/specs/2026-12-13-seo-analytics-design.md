# SEO and analytics — design

Date: 2026-12-13 · Size: small change

## Intent

People searching for an online Secret Santa tool ("secret santa generator", "draw names online",
"office secret santa") should find the site, and the owner should see how many visitors arrive, from
where, and which pages they use. Privacy is part of the product, so analytics must never receive
sign-in tokens, invite codes, event IDs or event names.

## Goals

- Public pages (`/`, `/new`) are fully readable by every crawler and link-preview bot.
- Private pages (`/join/*`, `/e/*`, `/events`, `/me`, `/signin`, `/auth/*`) stay out of search.
- Shared links show a proper preview card (WhatsApp, iMessage, Slack, X).
- Google Analytics 4 counts visits and page views, with cleaned page addresses.
- European visitors are asked before analytics cookies are set.

Non-goals: blog/content marketing, a framework migration, ads, custom-domain setup.
Anti-goal: any analytics payload containing a token, invite code, event ID or event name.

## Approaches considered

- **Build-time prerender of the homepage (chosen).** At build, render `Landing` to HTML and inject
  it into `dist/index.html`. Every crawler sees the content; the client still renders normally.
- Client-only meta tags. Simplest, but Bing and preview bots see an empty page.
- Full server rendering (Next.js or similar). A rebuild of the app for little gain, because the
  pages that would benefit should not be indexed.

Analytics: GA4 (chosen by the owner) over Umami and Cloudflare Web Analytics.
Consent: option A (chosen by the owner). Google Consent Mode v2, with analytics denied by default for
EU/EEA, UK and Switzerland visitors and granted elsewhere. A small consent bar appears only for those
visitors.

## Design

### Site URL

The canonical site URL comes from Netlify's build-time `URL` variable, which is the primary domain.
It falls back to `https://as-secret-santa.netlify.app`. If a custom domain later becomes primary,
canonical links, the sitemap and the preview tags follow it on the next build.

### SEO

- `index.html` head:
  - a keyword-led title and description
  - a canonical link and `og:url`
  - `og:image` (1200×630 PNG) and a `twitter:card` of type `summary_large_image`
  - `theme-color` and an apple-touch icon
  - JSON-LD for `WebApplication` (free, offers price 0) and `FAQPage`, built from the same `FAQ`
    array the landing page shows, so the two always match
- Prerender: a Vite build step server-renders `<Landing />` inside a `MemoryRouter`, with a
  signed-out auth context, into `#root`. `main.tsx` keeps `createRoot`, which replaces the
  identical markup.
- `robots.txt`: allow `/`, disallow the private paths, and point to the sitemap.
- `sitemap.xml`: lists `/` and `/new`. Both files are generated at build with the site URL.
- `X-Robots-Tag: noindex` headers on private paths, set in `netlify.toml`. A `usePageMeta` hook
  sets the per-route title, description and `robots` meta on the client.
- Preview image: an HTML card in the site's style, rendered to `public/og.png` once with headless
  Chrome and committed.

### Analytics

- `VITE_GA_MEASUREMENT_ID` is set at build time. When it is missing (local dev, tests), no analytics
  code loads.
- Load `gtag.js` with `send_page_view: false`. Set consent defaults first: denied for the EU/EEA, UK
  and CH region list, granted elsewhere.
- On every route change, send `page_view` with:
  - `page_location`: origin plus the cleaned path, with no query string
  - `page_title`: a fixed per-route label
  - `page_referrer`: the previous cleaned path for in-app navigation; empty on first load if the
    referrer is this site
- Cleaning rules: `/join/:code` → `/join/[code]`, `/e/:id/...` → `/e/[id]/...`, `/auth/verify?…` →
  `/auth/verify`. Any unknown path → `/[other]`.
- Consent bar: shown when the browser time zone is in Europe (`Europe/*`, `Atlantic/Reykjavik`,
  `Atlantic/Canary` and similar) and no choice is stored. Buttons "Allow" and "No thanks"; the
  choice is saved in `localStorage` and sent with `gtag('consent','update', …)`.
- Owner setup:
  - turn off Enhanced measurement → "Page changes based on browser history events", so GA never
    reads raw URLs
  - set `VITE_GA_MEASUREMENT_ID` in Netlify
  - add the property in Search Console (verify via GA) and submit `sitemap.xml`

### Tests

Unit tests:
- the path cleaner (every route pattern, query stripping, unknown paths)
- region and consent defaults
- that the robots and sitemap builders use the site URL

Build check: `dist/index.html` contains the prerendered heading and the JSON-LD, and `dist`
contains `robots.txt` and `sitemap.xml`.

## Left to the builder

Exact copy for titles and descriptions, the preview image's layout, the consent bar's styling within
the existing theme, and the file layout under `src/lib/`.
