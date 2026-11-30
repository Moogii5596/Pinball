-- Pinball registry: schema and tables.
-- Scope: the `pinball` schema only. Idempotent; safe to re-run.
-- Never run through `supabase db push` / `db reset` (the project belongs to S Project).

create schema if not exists pinball;

create table if not exists pinball.centers (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  name text not null check (length(btrim(name)) > 0)
);

create table if not exists pinball.machines (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  center_id uuid not null references pinball.centers (id) on delete cascade,
  name text not null check (length(btrim(name)) > 0)
);

create table if not exists pinball.sessions (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  machine_id uuid not null references pinball.machines (id) on delete cascade,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  stop_limit numeric check (stop_limit is null or stop_limit >= 0),
  stop_limit_unit text check (stop_limit_unit in ('marbles', 'mnt')),
  check (ended_at is null or ended_at >= started_at),
  check ((stop_limit is null) = (stop_limit_unit is null))
);

create table if not exists pinball.rounds (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  session_id uuid not null references pinball.sessions (id) on delete cascade,
  at timestamptz not null default now(),
  multiplier smallint not null check (multiplier >= 2),
  lit_holes int[] not null,
  landed_hole smallint not null check (landed_hole >= 1),
  bet integer not null check (bet > 0),
  hit boolean not null,
  check (hit = (landed_hole = any (lit_holes)))
);

create table if not exists pinball.marble_packages (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  name text not null check (length(btrim(name)) > 0),
  marbles integer not null check (marbles > 0),
  price_mnt integer not null check (price_mnt >= 0),
  active boolean not null default true
);

-- Marble ledger. center_id records where it happened; the stored balance is not split by centre.
-- A row with a session acts on that session's marbles in hand; a row without one acts on the stored balance.
create table if not exists pinball.marble_transactions (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  center_id uuid not null references pinball.centers (id) on delete restrict,
  session_id uuid references pinball.sessions (id) on delete cascade,
  at timestamptz not null default now(),
  type text not null check (type in ('buy', 'deposit', 'withdraw', 'spend', 'adjust')),
  marbles integer not null,
  amount_mnt integer check (amount_mnt is null or amount_mnt >= 0),
  package_id uuid references pinball.marble_packages (id) on delete set null,
  note text,
  check (case when type = 'adjust' then marbles <> 0 else marbles > 0 end),
  check (type <> 'buy' or amount_mnt is not null),
  check (type <> 'adjust' or length(btrim(coalesce(note, ''))) > 0),
  check (type not in ('deposit', 'withdraw') or session_id is not null)
);

create table if not exists pinball.lit_patterns (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  machine_id uuid not null references pinball.machines (id) on delete cascade,
  multiplier smallint not null check (multiplier >= 2),
  holes int[] not null,
  unique (machine_id, multiplier)
);

-- One row per user.
create table if not exists pinball.settings (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  min_bet integer not null default 5 check (min_bet > 0),
  max_bet integer not null default 0 check (max_bet >= 0),
  kelly_fraction numeric not null default 0.25 check (kelly_fraction in (0.25, 0.5, 1)),
  hole_count integer not null default 12 check (hole_count between 2 and 64),
  lit_counts jsonb not null default '{"2":8,"4":6,"6":4,"8":2,"10":1}'::jsonb,
  unique (user_id)
);

-- Indexes (requested ones plus foreign-key coverage for the performance advisor).
create index if not exists rounds_session_id_idx on pinball.rounds (session_id);
create index if not exists rounds_user_id_idx on pinball.rounds (user_id);
create index if not exists sessions_user_machine_idx on pinball.sessions (user_id, machine_id);
create index if not exists sessions_machine_id_idx on pinball.sessions (machine_id);
create index if not exists marble_transactions_user_at_idx on pinball.marble_transactions (user_id, at);
create index if not exists marble_transactions_center_id_idx on pinball.marble_transactions (center_id);
create index if not exists marble_transactions_session_id_idx on pinball.marble_transactions (session_id);
create index if not exists marble_transactions_package_id_idx on pinball.marble_transactions (package_id);
create index if not exists centers_user_id_idx on pinball.centers (user_id);
create index if not exists machines_user_id_idx on pinball.machines (user_id);
create index if not exists machines_center_id_idx on pinball.machines (center_id);
create index if not exists marble_packages_user_id_idx on pinball.marble_packages (user_id);
create index if not exists lit_patterns_user_id_idx on pinball.lit_patterns (user_id);
