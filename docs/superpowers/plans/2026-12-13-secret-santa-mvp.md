# Secret Santa MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A working, deployable-to-Netlify Secret Santa app: create → invite → join → draw → reveal → wishlist.

**Architecture:** Vite + React SPA in `src/`; a single Netlify Function (`netlify/functions/api.mts`, path `/api/*`) delegates to `server/app.ts` (`handle(req: Request): Promise<Response>`). Locally a Vite plugin mounts the same `handle` on `/api`, so dev is one process. Postgres via `postgres` (Neon) in prod, PGlite locally and in tests.

**Tech Stack:** React 18, react-router 6, Tailwind v4, TypeScript, zod, postgres, @electric-sql/pglite, Vitest, Netlify Functions v2. All dependency versions pinned exactly.

**Spec:** `docs/superpowers/specs/2026-12-13-secret-santa-mvp-design.md`

## Global Constraints
- No endpoint lists assignments; only `GET /api/events/:id/my-assignment` returns the caller's own.
- Recipient ids stored AES-256-GCM encrypted (`ASSIGNMENT_SECRET`); emails never contain recipient names.
- Session cookie `ss_session`: httpOnly, SameSite=Lax, Secure on https; DB stores SHA-256 of tokens only.
- Mutating requests with a foreign `Origin` are rejected (403).
- Minimum 3 participants to draw; draw/redraw run in a transaction with `FOR UPDATE` on the event row.
- Wishlist URLs must be http(s).
- Mobile-first; honour `prefers-reduced-motion`.

## Review Focus
1. Two organizer taps on "Draw" at once → exactly one draw, second gets 409. (test in Task 3)
2. Someone joins with an email that already has an account while signed out → no session for that account; a sign-in link is sent instead. (Task 3)
3. Squatter registers a victim's email; victim later signs in by email link → squatter's sessions/personal links revoked. (Task 3)
4. Join after deadline or after draw → 409 with a clear message. (Task 3)
5. Wishlist item URL `javascript:alert(1)` → 400. (Task 3)

---

### Task 1: Scaffold
**Files:** `package.json`, `vite.config.ts`, `tsconfig*.json`, `netlify.toml`, `index.html`, `src/main.tsx`, `src/styles.css`, `.gitignore`, `.env.example`
- [ ] Vite React TS app, Tailwind v4 via `@tailwindcss/vite`, fonts via `@fontsource-variable/{fraunces,inter}`.
- [ ] `netlify.toml`: build `pnpm build`, publish `dist`, functions `netlify/functions`, `external_node_modules = ["@electric-sql/pglite"]`, SPA fallback.
- [ ] Verify: `pnpm build` succeeds.

### Task 2: Server core + draw engine
**Files:** `server/db.ts`, `server/schema.ts`, `server/crypto.ts`, `server/draw.ts`, `server/http.ts`, `server/auth.ts`, `server/email.ts`; tests `server/draw.test.ts`, `server/crypto.test.ts`
**Interfaces (produces):**
- `getDb(): Promise<Db>`; `Db.query<T>(sql, params?) : Promise<T[]>`; `Db.tx<T>(fn: (db: Db) => Promise<T>)`; `createTestDb(): Promise<Db>`
- `drawAssignments(ids: string[], exclusions: [string,string][], rand?: (n:number)=>number): {ok:true, pairs: Map<string,string>} | {ok:false, reason:string, stuck:string[]}`
- `isValidAssignment(ids, exclusions, pairs): boolean`
- `encryptRecipient(id, aad): string`, `decryptRecipient(cipher, aad): string`, `newToken(): string`, `hashToken(t): string`
- [ ] Tests: no self-assignment over 500 random runs (n=3..30); each id gives and receives once; exclusions respected; couples in n=4 always valid; impossible case (n=3, A excludes B and C) → `ok:false, stuck:[A]`; n=2 with mutual exclusion → fail; crypto round-trip and wrong-AAD throws.
- [ ] Implement: rejection sampling up to 2000 shuffles, then MRV backtracking with shuffled options, node cap 200k.

### Task 3: API routes + access tests
**Files:** `server/app.ts`, `server/routes/*.ts`, `server/validation.ts`, test `server/api.test.ts`
Routes: `POST /api/auth/request-link`, `POST /api/auth/verify`, `POST /api/auth/logout`, `GET|PATCH /api/me`, `POST /api/me/rotate-link`, `POST /api/events`, `GET /api/invite/:code`, `POST /api/invite/:code/join`, `GET|PATCH /api/events/:id`, `POST /api/events/:id/leave`, `DELETE /api/events/:id/participants/:pid`, `POST|DELETE /api/events/:id/exclusions[/:xid]`, `POST /api/events/:id/draw`, `POST /api/events/:id/redraw`, `GET /api/events/:id/my-assignment`, `POST /api/events/:id/my-assignment/opened`, `GET|PUT /api/events/:id/wishlist`, `POST|PATCH|DELETE /api/events/:id/wishlist/items[/:iid]`, `POST|DELETE /api/events/:id/announcements[/:aid]`.
- [ ] Tests (via `handle(new Request(...))` with test DB): non-member GET event → 404; duplicate join → 409; participant sees own assignment only and response has no other pairs; organizer non-participant `my-assignment` → 403; recipient wishlist visible via my-assignment, owner via wishlist, no other route exposes it; plus Review Focus 1–5.

### Task 4: Frontend
**Files:** `src/lib/api.ts`, `src/lib/auth.tsx`, `src/components/*`, `src/pages/*`
Pages: Landing, SignIn, Verify, CreateEvent, Join, MyEvents, Dashboard, Participants, Reveal, Recipient, Wishlist, Profile, NotFound.
- [ ] Verify in browser at 375px and desktop: full flow with 3 users (separate sessions via sign-in links).

### Task 5: Reminders + docs
**Files:** `netlify/functions/reminders.mts` (`schedule: "@daily"`), `README.md` (setup, env, deploy, architecture decisions).
