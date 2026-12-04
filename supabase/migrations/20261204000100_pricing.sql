-- Pricing v2: prices live in the database (one source of truth), two currencies (INR for visitors in India, USD for everyone
-- else), a launch price on lifetime for the first N buyers, and access that follows the money (refunds and chargebacks take
-- it away again). Edge functions are the only writers; the browser only reads its own rows.
--
-- To change a price:          update public.plan_prices set amount = 34900 where plan = 'month' and currency = 'INR';
--                             (amounts are in the smallest unit: paise / cents. The Dodo product is re-priced on the next checkout.)
-- To change the launch size:  update public.pricing_settings set launch_seats = 200;
-- To end the launch now:      update public.pricing_settings set launch_enabled = false;
-- To give someone access:     update public.entitlements set comp_lifetime = true where user_id = '…';  then  select public.recompute_entitlement('…');

-- ------------------------------------------------------------------ prices
create table if not exists public.plan_prices (
  plan       text not null check (plan in ('month', 'six_months', 'lifetime', 'lifetime_launch')),
  currency   text not null check (currency in ('INR', 'USD')),
  amount     integer not null check (amount > 0), -- smallest currency unit, tax included
  updated_at timestamptz not null default now(),
  primary key (plan, currency)
);
comment on table public.plan_prices is 'What each plan costs, per currency, in paise/cents, tax included. lifetime_launch is the lifetime price while launch seats last.';

insert into public.plan_prices (plan, currency, amount) values
  ('month', 'INR', 29900), ('six_months', 'INR', 59900), ('lifetime', 'INR', 149900), ('lifetime_launch', 'INR', 99900),
  ('month', 'USD', 1200),  ('six_months', 'USD', 3900),  ('lifetime', 'USD', 8900),   ('lifetime_launch', 'USD', 4900)
on conflict (plan, currency) do nothing;

-- ------------------------------------------------------------------ launch settings (exactly one row)
create table if not exists public.pricing_settings (
  id             boolean primary key default true check (id),
  launch_enabled boolean not null default true,
  launch_seats   integer not null default 100 check (launch_seats >= 0),
  launch_ends_at timestamptz,  -- optional hard stop; null = runs until the seats are gone
  updated_at     timestamptz not null default now()
);
comment on table public.pricing_settings is 'Launch offer switch. launch_seats = how many lifetime purchases get the launch price (per Dodo mode, refunds give the seat back).';
insert into public.pricing_settings (id) values (true) on conflict (id) do nothing;

-- ------------------------------------------------------------------ Dodo products (created by the functions, one per mode/plan/currency)
create table if not exists public.dodo_products (
  mode       text not null check (mode in ('test', 'live')),
  plan       text not null,
  currency   text not null,
  product_id text not null unique,
  amount     integer not null, -- the price the product currently has at Dodo; re-priced when plan_prices changes
  updated_at timestamptz not null default now(),
  primary key (mode, plan, currency)
);

-- ------------------------------------------------------------------ payments: what was expected, what happened after
alter table public.payments drop constraint if exists payments_status_check;
alter table public.payments add constraint payments_status_check
  check (status in ('created', 'paid', 'failed', 'refunded', 'disputed', 'charged_back'));
alter table public.payments
  add column if not exists price_tier      text,                 -- plan_prices.plan that was charged (lifetime_launch vs lifetime)
  add column if not exists expected_amount integer,              -- what we asked Dodo to charge (amount_paise = what Dodo says was charged)
  add column if not exists mode            text,                 -- test | live
  add column if not exists product_id      text,
  add column if not exists country         text,                 -- visitor country from the edge (decides the currency)
  add column if not exists billing_country text,
  add column if not exists card_country    text,
  add column if not exists refunded_amount integer not null default 0,
  add column if not exists flags           text[] not null default '{}', -- e.g. amount_mismatch, card_country_mismatch: for a human to look at
  add column if not exists paid_at         timestamptz,
  add column if not exists updated_at      timestamptz not null default now();
comment on column public.payments.amount_paise is 'Amount charged in the smallest unit of `currency` (paise or cents). Name kept for compatibility.';
create index if not exists payments_user_idx on public.payments (user_id);
create index if not exists payments_launch_idx on public.payments (mode, price_tier) where price_tier = 'lifetime_launch';

-- ------------------------------------------------------------------ entitlements: complimentary access survives recomputes
alter table public.entitlements
  add column if not exists comp_lifetime boolean not null default false,
  add column if not exists comp_until    timestamptz;
-- anyone who has access today without a paid payment behind it was given it by hand: keep it as complimentary
update public.entitlements e
   set comp_lifetime = e.lifetime,
       comp_until    = case when e.lifetime then null else e.expires_at end
 where not exists (select 1 from public.payments p where p.user_id = e.user_id and p.status = 'paid');

-- ------------------------------------------------------------------ access = f(payments, comps)
-- Rebuilds a user's access from scratch, so any order of webhooks (paid, refunded, disputed, won) lands on the same answer.
-- Time plans stack in the order they were paid for: two monthly purchases give 60 days.
create or replace function public.recompute_entitlement(p_user uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  r record;
  ends timestamptz := null;
  best_plan text := null;
  has_lifetime boolean := false;
  c_life boolean := false;
  c_until timestamptz := null;
  row_exists boolean;
begin
  select true, comp_lifetime, comp_until into row_exists, c_life, c_until from public.entitlements where user_id = p_user;
  row_exists := coalesce(row_exists, false);
  c_life := coalesce(c_life, false);

  for r in
    select plan, coalesce(paid_at, created_at) as at from public.payments
     where user_id = p_user and status = 'paid'
     order by coalesce(paid_at, created_at)
  loop
    if r.plan = 'lifetime' then
      has_lifetime := true;
    else
      ends := greatest(coalesce(ends, r.at), r.at) + case r.plan when 'month' then interval '30 days' else interval '182 days' end;
      best_plan := r.plan;
    end if;
  end loop;

  if has_lifetime or c_life then
    insert into public.entitlements (user_id, plan, lifetime, expires_at) values (p_user, 'lifetime', true, null)
    on conflict (user_id) do update set plan = 'lifetime', lifetime = true, expires_at = null, updated_at = now();
    return;
  end if;

  if c_until is not null and (ends is null or c_until > ends) then
    ends := c_until;
    best_plan := coalesce(best_plan, 'month');
  end if;

  if ends is not null then
    insert into public.entitlements (user_id, plan, lifetime, expires_at) values (p_user, best_plan, false, ends)
    on conflict (user_id) do update set plan = excluded.plan, lifetime = false, expires_at = excluded.expires_at, updated_at = now();
  elsif row_exists then
    -- everything was refunded or charged back: access ends now (the row stays so comps can be added later)
    update public.entitlements set lifetime = false, expires_at = least(coalesce(expires_at, now()), now()), updated_at = now()
     where user_id = p_user;
  end if;
end;
$$;

-- ------------------------------------------------------------------ launch seats
create or replace function public.launch_status(p_mode text)
returns jsonb
language sql stable security definer set search_path = public
as $$
  with s as (select * from public.pricing_settings where id),
       sold as (select count(*)::int n from public.payments
                 where mode = p_mode and price_tier = 'lifetime_launch' and status in ('paid', 'disputed'))
  select jsonb_build_object(
    'enabled',   s.launch_enabled,
    'seats',     s.launch_seats,
    'sold',      sold.n,
    'remaining', greatest(s.launch_seats - sold.n, 0),
    'ends_at',   s.launch_ends_at,
    'active',    s.launch_enabled and sold.n < s.launch_seats and (s.launch_ends_at is null or s.launch_ends_at > now())
  ) from s, sold
$$;

-- ------------------------------------------------------------------ the old one-way grant is replaced by recompute_entitlement
drop function if exists public.grant_plan(uuid, text, text, text);

-- ------------------------------------------------------------------ who can touch what
alter table public.plan_prices      enable row level security;
alter table public.pricing_settings enable row level security;
alter table public.dodo_products    enable row level security;
revoke all on public.plan_prices, public.pricing_settings, public.dodo_products from anon, authenticated;
revoke all on function public.recompute_entitlement(uuid) from public, anon, authenticated;
revoke all on function public.launch_status(text) from public, anon, authenticated;
grant execute on function public.recompute_entitlement(uuid) to service_role;
grant execute on function public.launch_status(text) to service_role;
