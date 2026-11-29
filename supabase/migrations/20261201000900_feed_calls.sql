-- Log of calls to rate-limited job feeds (Adzuna's free trial: 25 calls a month), so the collector can stay inside the budget.
create table if not exists public.feed_calls (
  id bigint generated always as identity primary key,
  feed text not null,
  called_at timestamptz not null default now()
);
create index if not exists feed_calls_feed_time on public.feed_calls (feed, called_at desc);
alter table public.feed_calls enable row level security; -- no policies: only the server reads or writes it
grant all on public.feed_calls to service_role;
grant usage, select on sequence public.feed_calls_id_seq to service_role;

-- The 9:00 AM IST run is the one that asks for Adzuna (it also keeps its 15-hour look-back).
select cron.alter_job((select jobid from cron.job where jobname = 'scrape-jobs'), command := $cmd$
  select net.http_post(
    url := 'https://wsoahtpfjuihyyjorqwu.supabase.co/functions/v1/scrape-jobs',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body := '{"windowHours": 15, "adzuna": true}'::jsonb,
    timeout_milliseconds := 120000
  );
$cmd$);
