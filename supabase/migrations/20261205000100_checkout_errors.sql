-- Why a checkout could not open, as Dodo or our checks reported it. Read by the team only (no client access), kept short.
create table if not exists public.checkout_errors (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  user_id uuid,
  mode text,
  plan text,
  stage text not null,
  status integer,
  detail text
);
alter table public.checkout_errors enable row level security;
revoke all on public.checkout_errors from anon, authenticated;
create index if not exists checkout_errors_created on public.checkout_errors (created_at desc);
