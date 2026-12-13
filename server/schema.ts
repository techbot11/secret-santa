/**
 * Idempotent schema, applied on first connection (cold start). Every statement is IF NOT EXISTS,
 * so it is safe to run repeatedly against Netlify DB (Neon) and embedded PGlite alike.
 */
export const SCHEMA = /* sql */ `
create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  name text not null,
  email_verified_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists sessions (
  token_hash text primary key,
  user_id uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists sessions_user_idx on sessions(user_id);

create table if not exists login_tokens (
  token_hash text primary key,
  user_id uuid not null references users(id) on delete cascade,
  kind text not null check (kind in ('magic', 'personal')),
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  used_at timestamptz
);
create index if not exists login_tokens_user_idx on login_tokens(user_id, kind, created_at);

create table if not exists events (
  id uuid primary key default gen_random_uuid(),
  invite_code text not null unique,
  organizer_id uuid not null references users(id) on delete cascade,
  organizer_name text not null,
  name text not null,
  description text not null,
  exchange_date date not null,
  join_deadline date not null,
  timezone text not null default 'UTC',
  currency text not null default 'INR',
  budget integer not null check (budget > 0),
  budget_min integer check (budget_min is null or budget_min > 0),
  budget_max integer check (budget_max is null or budget_max > 0),
  location text,
  rules text,
  welcome_message text,
  status text not null default 'open' check (status in ('open', 'drawn')),
  draw_version integer not null default 0,
  drawn_at timestamptz,
  visibility text not null default 'private' check (visibility in ('private', 'public')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (join_deadline <= exchange_date),
  check (budget_min is null or budget_max is null or budget_min <= budget_max)
);
create index if not exists events_organizer_idx on events(organizer_id);
create index if not exists events_exchange_idx on events(status, exchange_date);

create table if not exists participants (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  display_name text not null,
  avatar text,
  joined_at timestamptz not null default now(),
  unique (event_id, user_id)
);
create index if not exists participants_user_idx on participants(user_id);

create table if not exists exclusions (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  giver_id uuid not null references participants(id) on delete cascade,
  recipient_id uuid not null references participants(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (event_id, giver_id, recipient_id),
  check (giver_id <> recipient_id)
);

-- recipient_cipher: AES-256-GCM(recipient participant id), unreadable without ASSIGNMENT_SECRET.
-- recipient_tag: HMAC(event, recipient) so the database itself guarantees nobody receives twice
-- without revealing who the recipient is.
create table if not exists assignments (
  event_id uuid not null references events(id) on delete cascade,
  giver_id uuid not null references participants(id) on delete cascade,
  recipient_cipher text not null,
  recipient_tag text not null,
  draw_version integer not null,
  revealed_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (event_id, giver_id),
  unique (event_id, recipient_tag)
);

create table if not exists wishlists (
  participant_id uuid primary key references participants(id) on delete cascade,
  interests text,
  colors text,
  sizes text,
  dislikes text,
  notes text,
  updated_at timestamptz not null default now()
);

create table if not exists wishlist_items (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references participants(id) on delete cascade,
  title text not null,
  url text,
  description text,
  price text,
  created_at timestamptz not null default now()
);
create index if not exists wishlist_items_participant_idx on wishlist_items(participant_id, created_at);

create table if not exists announcements (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists announcements_event_idx on announcements(event_id, created_at);

create table if not exists notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  event_id uuid references events(id) on delete cascade,
  kind text not null,
  status text not null,
  dedupe_key text unique,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on notifications(user_id, created_at);
`
