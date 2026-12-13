# SEO and Analytics Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the public pages fully indexable and shareable, keep private pages out of search, and add GA4 with cleaned URLs and Europe-only consent.

**Architecture:**
- **Pure helpers** for SEO (`src/lib/seo.ts`) and analytics (`src/lib/analytics.ts`), unit-tested in Node.
- **Post-build script** (`scripts/prerender.ts`, run by Node 24 type stripping) that does four things:
  - loads `src/prerender.tsx` through Vite's SSR loader
  - injects the rendered landing page and JSON-LD into `dist/index.html`
  - writes `robots.txt` and `sitemap.xml`
  - asserts the output
- **Client component** `<SiteChrome />` that sets per-route meta, sends cleaned page views and shows the consent bar.

**Tech Stack:** Vite 8, React 19, react-router 8, react-dom/server, Vitest 5, Netlify headers, gtag.js.

**Spec:** `docs/superpowers/specs/2026-12-13-seo-analytics-design.md`

## Global Constraints

- **Site URL:** `process.env.URL` at build, else `https://as-secret-santa.netlify.app`. Exposed to the client and HTML as `VITE_SITE_URL`, with no trailing slash.
- **Analytics ID:** loaded only when `VITE_GA_MEASUREMENT_ID` is set.
- **Nothing private reaches GA:** no query string, invite code, event ID or event name in any payload.
- **Consent regions** (EU/EEA + UK + CH): AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO GB CH.
- **Ads signals always denied:** `ad_storage`, `ad_user_data`, `ad_personalization`. Google signals off.
- **Private paths** (noindex, disallowed in robots): `/join/`, `/e/`, `/events`, `/me`, `/signin`, `/auth/`.
- **Dependencies:** pin exact versions, and add none unless needed.

## Review Focus

1. `/auth/verify?token=…` on first load: the first page_view must be `/auth/verify`, with no token.
2. Trailing slashes and odd casing (`/E/ID/`, `/join/abc/`): they must still clean to the bracketed form, never pass through raw.
3. A stored "No thanks" choice survives a reload, and gtag never gets a granted update afterwards.
4. Build without `URL` (local `pnpm build`): the fallback URL is used and the build still passes its own checks.
5. Signed-in visitor on `/`: the prerendered signed-out markup is replaced cleanly, with no duplicated content.

---

### Task 1: SEO helpers

**Files:** Create `src/lib/seo.ts` and `src/lib/seo.test.ts`. Modify `vitest.config.ts` to add `src/**/*.test.ts` to the include list.

**Interfaces — produces:**
- `siteUrlFromEnv(env): string`
- `buildRobots(siteUrl): string`
- `buildSitemap(siteUrl, paths: string[], lastmod: string): string`
- `buildJsonLd(siteUrl, faq: {q:string;a:string}[]): object[]`
- `PAGE_META: Record<string, {title, description, index: boolean}>`, keyed by cleaned path
- `metaFor(cleanedPath)`

- [ ] **Step 1: Write the tests.**
  - `siteUrlFromEnv({URL:'https://x.dev/'})` returns `'https://x.dev'`.
  - `siteUrlFromEnv({})` returns the fallback.
  - The robots output contains `Disallow: /join/` and `Sitemap: https://x.dev/sitemap.xml`.
  - The sitemap contains `<loc>https://x.dev/</loc>` and `<loc>https://x.dev/new</loc>`.
  - The JSON-LD has a `FAQPage` whose `mainEntity` count equals the FAQ count.
  - `metaFor('/e/[id]').index` is false, and `metaFor('/').index` is true.
- [ ] **Step 2:** Run `pnpm vitest run src/lib/seo.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3:** Implement. JSON-LD has two parts:
  - a `WebApplication` with `applicationCategory: 'LifestyleApplication'` and `offers.price: '0'`
  - a `FAQPage`
- [ ] **Step 4:** Run the tests. Expected: PASS.

### Task 2: Analytics core

**Files:** Create `src/lib/analytics.ts` and `src/lib/analytics.test.ts`.

**Interfaces — produces:**
- `cleanPath(pathname): string`
- `CONSENT_REGIONS: string[]`
- `isEuropeanTimeZone(tz: string | undefined): boolean`
- `initAnalytics(id: string): void`
- `trackPageView(pathname: string): void`
- `getConsent(): 'granted'|'denied'|null`
- `setConsent(v): void`
- `needsConsentPrompt(tz?): boolean`

- [ ] **Step 1: Write the tests.** `cleanPath` maps as follows:

  | Input | Output |
  |---|---|
  | `/join/AbC123` | `/join/[code]` |
  | `/join/AbC123/` | `/join/[code]` |
  | `/e/550e8400-e29b-41d4-a716-446655440000/reveal` | `/e/[id]/reveal` |
  | `/E/xyz` | `/e/[id]` |
  | `/auth/verify` | `/auth/verify` |
  | `/` | `/` |
  | `/new` | `/new` |
  | `/events` | `/events` |
  | `/unknown/thing` | `/[other]` |
  | `/e/x/secret-sub` | `/e/[id]/[other]` |

  The other assertions:
  - `isEuropeanTimeZone('Europe/Berlin')` is true, and `'Asia/Kolkata'` and `undefined` are false.
  - `CONSENT_REGIONS` includes `'GB'`, `'CH'` and `'DE'`.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement.
  - `initAnalytics` pushes, in order:
    - the consent default for the regions (all denied)
    - the global default (analytics granted, ads denied)
    - an update if a stored choice exists
    - `js`
    - `config` with `send_page_view:false`, `allow_google_signals:false`, `allow_ad_personalization_signals:false`, and a cleaned `page_location`
  - Then it appends the gtag script.
  - `trackPageView` sends `page_view` with:
    - `page_location: origin + cleanPath`
    - `page_title: metaFor(clean).title`
    - `page_referrer`: the previous cleaned URL, or `''` if the first-load referrer is same-origin
  - It is a no-op until initialised.
- [ ] **Step 4:** Run the tests. Expected: PASS.

### Task 3: Wire into the app

**Files:**
- Modify `index.html`: title, description, canonical and `og:*`/`twitter:*` using `%VITE_SITE_URL%`, plus an apple-touch-icon.
- Modify `vite.config.ts`: set `process.env.VITE_SITE_URL ??= siteUrlFromEnv(process.env)`.
- Modify `src/pages/Landing.tsx`: export `FAQ`.
- Create `src/components/SiteChrome.tsx`.
- Modify `src/App.tsx`: render `<SiteChrome />` in place of `ScrollToTop`.

**Interfaces — consumes:** `metaFor` and `cleanPath` from Tasks 1 and 2.

- [ ] **Step 1:** `SiteChrome` handles these on each route change:
  - scroll to top
  - set `document.title`, the description meta and the robots meta (`noindex` when `!index`)
  - call `trackPageView`

  It calls `initAnalytics` once when the ID is set, and renders `ConsentBar` when `needsConsentPrompt()`. The bar says "We'd like to count visits with Google Analytics. Allow?", with buttons "Allow" and "No thanks", in the existing card style, fixed to the bottom.
- [ ] **Step 2:** Run `pnpm typecheck && pnpm test`. Expected: PASS.

### Task 4: Build pipeline and headers

**Files:**
- Create `src/prerender.tsx`, exporting `render(): string` and `FAQ`.
- Create `scripts/prerender.ts`.
- Modify `package.json`: set `build` to `tsc --noEmit -p tsconfig.json && vite build && node scripts/prerender.ts`.
- Modify `netlify.toml`: add `X-Robots-Tag: noindex` header blocks for each private path.

- [ ] **Step 1: The render function.** `render()` returns `renderToString(<MemoryRouter initialEntries={['/']}><AuthProvider><ToastProvider><Landing/></ToastProvider></AuthProvider></MemoryRouter>)`.
- [ ] **Step 2: The script.** `scripts/prerender.ts` does the following:
  - creates a Vite server (`appType:'custom'`, `server.middlewareMode`)
  - loads the module through `ssrLoadModule`
  - replaces `<div id="root"></div>` with the rendered markup
  - injects `<script type="application/ld+json">` before `</head>`
  - writes `dist/robots.txt` and `dist/sitemap.xml`
  - asserts that the output has the h1 text, the JSON-LD and no leftover `%VITE_`; otherwise it exits 1
- [ ] **Step 3:** Run `pnpm build`, then `grep -c "Make Christmas a little more magical" dist/index.html` (≥1) and `ls dist/robots.txt dist/sitemap.xml`.
- [ ] **Step 4:** Run `netlify build --offline`. Expected: completes.

### Task 5: Preview images

**Files:** Create `scripts/og/og.html`. Create `public/og.png` (1200×630) and `public/apple-touch-icon.png` (180×180).

- [ ] **Step 1:** Render with headless Chrome: `--headless --screenshot --window-size=1200,630`. Check the dimensions with `sips -g pixelWidth -g pixelHeight`.

### Task 6: Verify

- [ ] Run the dev server with `VITE_GA_MEASUREMENT_ID=G-TEST000000`. In the browser, visit `/`, `/join/SOMECODE` and `/auth/verify?token=abc`.
- [ ] Read `window.dataLayer` and check that every `page_location` is cleaned, with no token or code.
- [ ] Show the consent bar by setting a European time zone, then check that Allow and No thanks persist across a reload.
- [ ] Run `pnpm test`, `pnpm build` and `netlify build --offline`.
