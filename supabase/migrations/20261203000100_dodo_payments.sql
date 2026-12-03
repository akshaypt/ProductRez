-- Payments move from Razorpay to Dodo Payments. Nothing was ever charged through Razorpay (it was never configured),
-- so the columns are renamed in place. order_ref = the Dodo checkout session id, provider_payment_id = the Dodo payment id.
alter table public.payments rename column razorpay_order_id to order_ref;
alter table public.payments rename column razorpay_payment_id to provider_payment_id;
alter table public.payments add column if not exists provider text not null default 'dodo';

create or replace function public.grant_plan(p_user uuid, p_plan text, p_order text, p_payment text)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  cur public.entitlements;
  base timestamptz;
  add_interval interval;
begin
  -- idempotent per payment id: Dodo retries webhooks and the return page also confirms
  if exists (select 1 from public.payments where provider_payment_id = p_payment and status = 'paid') then
    return;
  end if;

  update public.payments
     set status = 'paid', provider_payment_id = p_payment
   where order_ref = p_order and user_id = p_user;

  select * into cur from public.entitlements where user_id = p_user;

  if p_plan = 'lifetime' then
    insert into public.entitlements (user_id, plan, lifetime, expires_at)
    values (p_user, 'lifetime', true, null)
    on conflict (user_id) do update set plan = 'lifetime', lifetime = true, expires_at = null, updated_at = now();
    return;
  end if;

  if cur.lifetime then return; end if; -- already forever
  add_interval := case p_plan when 'month' then interval '30 days' else interval '182 days' end;
  base := greatest(coalesce(cur.expires_at, now()), now());
  insert into public.entitlements (user_id, plan, lifetime, expires_at)
  values (p_user, p_plan, false, base + add_interval)
  on conflict (user_id) do update set plan = excluded.plan, expires_at = excluded.expires_at, updated_at = now();
end;
$$;
revoke all on function public.grant_plan(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.grant_plan(uuid, text, text, text) to service_role;
