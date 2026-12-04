-- Read-only access for PostHog's data warehouse. PostHog connects as posthog_reader and sees only the views in the
-- `analytics` schema: product, payment and usage data keyed by user id. Nothing here exposes resume text, contact
-- details, emails or salaries (resumes, resume_submissions, latest_scan, user_pay and score reports stay out).
-- The views run as their owner, so row-level security on the underlying tables doesn't hide rows from the reader,
-- and the reader has no access to any table directly. Its password is set by hand in the SQL editor, never in a file.

create schema if not exists analytics;

create or replace view analytics.users as
  select id as user_id, created_at, last_sign_in_at, (raw_app_meta_data->>'provider') as sign_in_provider
  from auth.users;

create or replace view analytics.payments as
  select id, user_id, plan, price_tier, amount_paise as amount_minor, expected_amount, refunded_amount, currency, status,
         provider, mode, product_id, provider_payment_id, order_ref as checkout_session_id, country, billing_country,
         card_country, flags, created_at, paid_at, updated_at
  from public.payments;

create or replace view analytics.entitlements as
  select user_id, plan, lifetime, expires_at, comp_lifetime, comp_until, updated_at from public.entitlements;

create or replace view analytics.score_checks as
  select id, user_id, overall as score, created_at from public.score_usage;

create or replace view analytics.resource_progress as
  select user_id, resource_id, done, bookmarked, updated_at from public.resource_progress;

create or replace view analytics.resources as
  select id, title, source, kind, topics, level, minutes, free from public.resources;

create or replace view analytics.jobs as
  select id, title, company, company_id, location, country, market, work_mode, level, track, archetype, department,
         source, salary_min, salary_max, salary_currency, is_active, posted_at, first_seen_at, last_seen_at
  from public.jobs;

create or replace view analytics.tracked_companies as
  select id, name, ats, archetype, active, last_run_at, last_status, last_job_count from public.tracked_companies;

create or replace view analytics.scrape_runs as
  select id, started_at, finished_at, companies_total, companies_ok, companies_failed, jobs_seen, jobs_stored, deactivated, purged, partial
  from public.scrape_runs;

create or replace view analytics.plan_prices as select plan, currency, amount, updated_at from public.plan_prices;
create or replace view analytics.pricing_settings as select launch_enabled, launch_seats, launch_ends_at, updated_at from public.pricing_settings;

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'posthog_reader') then
    create role posthog_reader login noinherit nocreatedb nocreaterole connection limit 5;
  end if;
end $$;
alter role posthog_reader set statement_timeout = '5min';
alter role posthog_reader set default_transaction_read_only = on;

revoke all on schema analytics from public;
grant usage on schema analytics to posthog_reader;
grant select on all tables in schema analytics to posthog_reader;
-- nothing else: no public schema tables, no functions
revoke all on all tables in schema analytics from anon, authenticated;
