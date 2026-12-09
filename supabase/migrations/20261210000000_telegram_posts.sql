-- Daily PM jobs drop to the public Telegram channel (function telegram-post). Each role is posted at most once.
create table if not exists public.telegram_posts (
  job_id text primary key,
  market text not null check (market in ('india', 'us')),
  message_id bigint,
  post_day date not null,
  posted_at timestamptz not null default now()
);
alter table public.telegram_posts enable row level security; -- server only, no client policies

-- pg_cron is UTC. India 10:30 IST = 05:00 UTC. US 21:45 IST = 16:15 UTC (11:15 New York in winter).
do $$
declare hdr text := $h$jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret'))$h$;
begin
  perform cron.schedule('telegram-india', '0 5 * * *',
    format($c$select net.http_post(url := 'https://wsoahtpfjuihyyjorqwu.supabase.co/functions/v1/telegram-post', headers := %s, body := '{"market": "india", "count": 5}'::jsonb, timeout_milliseconds := 30000);$c$, hdr));
  perform cron.schedule('telegram-us', '15 16 * * *',
    format($c$select net.http_post(url := 'https://wsoahtpfjuihyyjorqwu.supabase.co/functions/v1/telegram-post', headers := %s, body := '{"market": "us", "count": 5}'::jsonb, timeout_milliseconds := 30000);$c$, hdr));
end $$;
