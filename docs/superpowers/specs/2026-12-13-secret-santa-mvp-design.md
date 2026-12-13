# Secret Santa MVP — Design

## Intent
A private Secret Santa app for friends, families and small groups. An organizer creates an event,
shares a link (mostly via WhatsApp, opened on phones), people join, the organizer runs the draw,
and each participant privately opens a gift box revealing who they buy for, plus that person's
wishlist. Priorities, in order: exceptional mobile UX, simple create/join, a draw that can't be
wrong, strong confidentiality, low hosting cost.

## Goals / non-goals / anti-goals
- Goals: create event, invite link + WhatsApp share, join without a password, organizer manages
  participants and exclusions, server-side draw, reveal experience, wishlists, dashboard with
  countdown + announcements, profile/settings, email notifications when configured.
- Non-goals (v1): public events, discovery, Google login, WhatsApp Business API, AI gift ideas,
  premium plans.
- Anti-goals: anyone other than the giver can learn a pairing (including the organizer and anyone
  with frontend state / logs / URLs); a draw that silently violates rules; generic AI-looking UI.

## Constraints (user decided)
- React app (Vite + TypeScript), hosted on Netlify.
- Database: Netlify DB (Neon Postgres). No JSON-file DB (functions have no durable disk).

## Approaches considered
1. No DB, client only — rejected: assignments would sit in the browser.
2. JSON-file DB in functions — rejected: Netlify function filesystem is ephemeral.
3. **Netlify Functions + Neon Postgres (chosen)** — real constraints, server-enforced permissions,
   free tier fits.

## Architecture
- `src/` — Vite + React 18 + TypeScript + Tailwind + react-router. Mobile-first.
- `netlify/functions/api.mts` — one function routing `/api/*` (keeps cold starts and shared code
  simple). All authorization happens here.
- `server/` — shared backend code: db adapter, schema/migrations, auth/session, draw engine,
  crypto, email, route handlers.
- DB adapter: `postgres` driver against `NETLIFY_DATABASE_URL` in production; PGlite (embedded
  Postgres, persisted to `.data/`) locally when no URL is set; in-memory PGlite in tests. One SQL
  schema for all three.

## Identity & access (my call)
- No passwords. A `users` row is created on first create/join, keyed by email (lowercased).
- Session: random 32-byte token in an httpOnly, Secure, SameSite=Lax cookie; only its SHA-256
  hash is stored (`sessions`).
- "Magic link": `POST /api/auth/link` emails a single-use, 30-minute login token (hash stored).
  Without `RESEND_API_KEY`, the link is logged server-side in dev only and the UI tells the user
  to use the link they saved. After joining/creating, the user is shown their personal sign-in
  link once (to bookmark), and it is emailed if email is configured.
- Roles per event: organizer (events.organizer_id) and participant (event_participants). Organizer
  is also a participant by default (toggle at creation: "I'm taking part").
- Every handler loads the caller's membership and checks role. Non-members get 404 for event
  internals (no existence leak beyond the public invite preview).

## Confidentiality of assignments
- `assignments(event_id, giver_participant_id, recipient_cipher)` — recipient id encrypted with
  AES-256-GCM using `ASSIGNMENT_SECRET`, with event+giver as associated data. Raw DB access cannot
  read pairings without the key.
- The only endpoint returning assignment data is `GET /api/events/:id/my-assignment`, which
  decrypts only the caller's own row. No endpoint lists assignments. Nothing is logged.
- Organizer sees draw status and counts only.
- Redraw: organizer must type the event name to confirm; allowed only before the exchange date;
  deletes and recreates assignments in one transaction, increments `draw_version`, notifies all
  participants.

## Draw engine
- Pure function `draw(participantIds, exclusions, rng)` → map giver→recipient.
- Rules: no self, each gives once and receives once (a permutation), exclusions respected
  (directional; UI creates them in pairs by default, e.g. couples).
- Algorithm: randomized backtracking over a shuffled order with most-constrained-first; returns
  `null` if no valid assignment exists, with a diagnostic (who has zero options, or "constraints
  too tight"). Validated by an independent `isValidAssignment` before commit.
- Commit inside a transaction with `SELECT ... FOR UPDATE` on the event and a status check
  (`open` → `drawn`) so concurrent clicks cannot double-draw. Minimum 3 participants.

## Data model
users, sessions, login_tokens, events (slug invite code, status open|drawn, budget fields, dates,
rules, welcome message, draw_version), event_participants (unique (event_id, user_id), display
name, avatar data URL ≤ 200KB), exclusions (event_id, a, b, unique), assignments,
wishlists (per participant: interests, colors, sizes, dislikes, notes), wishlist_items,
announcements, notifications (log of emails sent: type, status).
Invitations are the event's invite code; no separate invitations table (my call: keeps it simple).

## Pages
Landing, Sign in (email link), Create event, Join (invite preview → name/email/avatar), Event
dashboard (organizer and participant views), Participants (manage + exclusions), Reveal
(gift box), Recipient profile + wishlist, My wishlist, Profile & settings.

## Visual direction
Cream/off-white base, deep forest green primary, Christmas red sparingly, gold accents. Serif
display face (Fraunces) + clean sans (Inter). Mostly flat surfaces and dividers rather than card
stacks; one hand-drawn-feeling SVG gift + subtle snowfall; motion via CSS (respects
prefers-reduced-motion).

## Notifications
Resend when `RESEND_API_KEY` is set: invitation/registration confirmation, assignment ready,
redraw notice, reminder (scheduled Netlify function daily: 7 days and 1 day before exchange).

## Testing
Vitest: draw engine (property tests over random groups and exclusions, impossible cases), crypto
round-trip, API access control against PGlite (non-member blocked, participant sees only own
assignment, organizer cannot read others, wishlist visible only to owner + their Santa, duplicate
join rejected, double-draw prevented).

## Left to the builder
Exact copy, illustration details, component structure.
