-- Bullet coach: one row per AI rewrite a person asked for.
-- Repeat clicks on the same bullet return the saved options (no AI call), and the row count gives a daily cap.
-- Only a hash of the bullet is stored, with the options returned. Rows go with the account.
create table if not exists public.bullet_rewrites (
  id bigserial primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  key text not null,
  options jsonb not null,
  created_at timestamptz not null default now(),
  unique (user_id, key)
);
create index if not exists bullet_rewrites_user_time on public.bullet_rewrites (user_id, created_at desc);
-- Written and read only by the rewrite-bullet function (service role); no client access.
alter table public.bullet_rewrites enable row level security;
