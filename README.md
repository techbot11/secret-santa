# Secret Santa

A private Secret Santa app for friends, families and small groups. Create an event, share the link on
WhatsApp, let people join from their phones, draw names, and let everyone privately unwrap who they're
buying for — along with that person's wishlist.

React (Vite + TypeScript + Tailwind) frontend, Netlify Functions backend, Netlify DB (Neon Postgres).

## Features

- **Events** — name, description, exchange date, joining deadline, budget (with optional range), location,
  house rules, welcome message. Organizer can take part or just organize.
- **Invitations** — unique link, copy button, WhatsApp share, native share sheet on mobile.
- **Joining without a password** — name + email (+ optional photo, resized in the browser). Duplicate
  registrations are blocked. Everyone gets a private *personal link* to get back in on any device.
- **Sign-in by email link** — single-use, 30-minute links (needs email configured, see below).
- **Exclusions** — keep couples/housemates apart, one-way or both ways.
- **Server-side draw** — no self-assignment, everyone gives and receives exactly once, exclusions respected.
  If the rules make a fair draw impossible, the organizer is told who is blocked instead of getting a bad draw.
  Two simultaneous "Draw" taps produce exactly one draw.
- **Reveal** — gift box that opens to a gift tag with your person's name, then their wishlist, budget and a countdown.
- **Wishlists** — gift ideas with links, details and price; interests, colours, sizes, things to avoid.
  Visible only to the owner and their Secret Santa.
- **Dashboard** — organizer and participant views, countdown, announcements, participant list,
  "X of Y have opened their gift".
- **Redraw** — organizer must type the event name; only before the exchange date; everyone is notified.
- **Emails** (via Resend or Brevo, optional) — sign-in links, event created, joined, "your Secret Santa is ready",
  redraw notice, reminders 7 days and 1 day before the exchange (scheduled function, daily).

## Privacy model

- Pairings are drawn on the server and stored **encrypted** (AES-256-GCM, key from `ASSIGNMENT_SECRET`).
  A raw database dump does not reveal who got whom. A keyed hash lets the database itself enforce
  "everyone receives once" without revealing recipients.
- The only endpoint that returns assignment data is `GET /api/events/:id/my-assignment`, and it returns
  the caller's own match only. The organizer has no view of the pairs. Emails never contain names of matches.
- Every permission check happens in the API (`server/context.ts`, route handlers). Non-members get 404.
- Sessions: random token in an `HttpOnly; SameSite=Lax; Secure` cookie, only its SHA-256 stored.
  Cross-site state-changing requests are rejected.
- Someone can't take over an account by typing its email: joining with an existing email sends a sign-in
  link instead of signing in. The first email-link sign-in to an address also revokes any sessions/personal
  links created before the address was confirmed.

## Run locally

Requires Node 24 and pnpm.

```bash
pnpm install
pnpm dev          # http://localhost:5173 — SPA + API + embedded Postgres (PGlite, stored in .data/)
pnpm test         # draw engine, crypto and API access-control tests
pnpm build        # type-check + production build
```

Locally, no email is sent: sign-in links are shown on screen ("Development mode"). Delete `.data/` to reset.

## Deploy to Netlify

This folder is not linked to any Netlify site yet. Create a **new** site for it.

1. Put the code in a Git repo and push it (or deploy straight from the CLI, step 5).
2. Create the site: `netlify init` (choose *Create & configure a new project*), or "Add new project"
   in the Netlify UI and pick the repo. Build settings come from `netlify.toml`.
3. Create the database: make a free project at [neon.tech](https://neon.tech) in the same region as
   your functions (Netlify's default is AWS US East (Ohio)). Copy the **pooled** connection string and
   set it as `DATABASE_URL`. Tables are created on the first request. (On Netlify's credit-based plans,
   Netlify Database's `NETLIFY_DB_URL` also works.)
4. Set environment variables (Site configuration → Environment variables):
   - `ASSIGNMENT_SECRET` — **required**. e.g. `openssl rand -base64 48`. Keep it safe; changing it makes
     existing draws unreadable.
   - Email — strongly recommended. Without email, people who lose their personal link can't sign back
     in. See [Email](#email) below.
   - `APP_URL` — optional; your canonical URL for links in emails (defaults to Netlify's site URL).
5. Deploy: push to the connected branch, or `netlify deploy --build --prod`.

### Email

Pick one provider. Both have free plans, and both need a domain you own (a `*.netlify.app` address
can't be verified). Set `EMAIL_FROM` to an address on that domain, e.g. `Secret Santa <santa@yourdomain.com>`.

| | Resend | Brevo |
|---|---|---|
| Free plan | 3,000 a month, 100 a day | 300 a day |
| Variables | `RESEND_API_KEY`, `EMAIL_FROM` | `BREVO_API_KEY`, `EMAIL_FROM` (required) |
| Domain setup | Domains → add and verify | Senders, domains & IPs → Domains → authenticate |

**Brevo: turn off IP blocking.** Brevo blocks API calls from unknown IP addresses (it switches this on
30 days after a key is first used). Netlify Functions don't send from fixed addresses, so emails would
start failing. In Brevo go to Settings → Security → Authorised IPs and choose *Deactivate blocking*.

If both keys are set, Resend is used unless `EMAIL_PROVIDER=brevo`. A send the provider rejects is
recorded as `failed` in the `notifications` table, and the function log shows the HTTP status.

### Analytics (Google Analytics 4)

Set `VITE_GA_MEASUREMENT_ID` (e.g. `G-XXXXXXXXXX`) in Netlify for the production context. Without it no
analytics code loads. The app sends every page view itself, with cleaned addresses: invite codes,
event IDs, sign-in tokens and event names never reach Google. European visitors get a consent bar.

**Required in GA4** (Admin → Data streams → your web stream → Enhanced measurement): **turn it off
entirely.** Its automatic events read raw page addresses and link targets. Outbound clicks, for
example, would report the WhatsApp share link, which contains the event name and invite code.

Search Console: add the site as a URL-prefix property and verify with "Google Analytics", then submit
`/sitemap.xml`.

### Search

`/` and `/new` are prebuilt as real HTML at build time (`scripts/prerender.ts`). Every other address
gets an empty app shell (`app.html`). Private pages send `X-Robots-Tag: noindex`. The canonical URL
follows Netlify's primary domain, so adding a custom domain needs no code change.

`netlify build --offline` reproduces the production build locally (it bundles `api` and `reminders` functions).

## Architecture

```
src/                     React SPA (react-router)
  pages/                 Landing, Auth (sign in / verify / profile), EventForm (create/edit), Join,
                         Events (list + dashboard), Participants, Santa (reveal / recipient / wishlist)
  components/            ui (design system), festive (gift tag, gift box, snow), layout
  lib/                   API client + types, auth context
server/                  Web-standard request handler shared by Netlify and the dev server
  app.ts                 router, origin check, error handling
  routes/                account, events (create/join/manage), santa (draw, assignment, wishlist)
  draw.ts                assignment algorithm (+ draw.test.ts)
  crypto.ts              AES-GCM, tokens (+ crypto.test.ts)
  db.ts / schema.ts      Postgres via `postgres` (prod) or PGlite (dev/tests); idempotent schema
  auth.ts, email.ts      sessions & links, emails (Resend or Brevo)
netlify/functions/       api.mts (/api/*), reminders.mts (daily)
```

Decisions:
- **Netlify DB over a JSON file** — Netlify Functions have no durable disk; a client-only app would expose pairings.
- **One API function** — fewer cold starts and one place for auth.
- **Draw algorithm** — rejection sampling over uniform random permutations (unbiased), then randomized
  most-constrained-first backtracking for tight exclusion sets; an independent validator checks the result
  before it is committed inside a `FOR UPDATE` transaction.
- **Future-ready** — `events.visibility` exists for public events later; wishlists are per event today.

Design and plan docs: `docs/superpowers/specs/2026-12-13-secret-santa-mvp-design.md`,
`docs/superpowers/plans/2026-12-13-secret-santa-mvp.md`.
