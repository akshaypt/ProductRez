-- The collector now reads 850+ company boards, more than one function call can hold in memory. Each run is split into 4 shards, started
-- five minutes apart (pg_cron is UTC):
--   morning, 9:00 AM IST = 03:30 UTC onward, 15-hour look-back (jobs scrape-jobs, scrape-jobs-m1..m3)
--   evening, 6:00 PM IST = 12:30 UTC onward, 9-hour look-back (jobs scrape-jobs-evening, scrape-jobs-e1..e3)
-- Shard 0 keeps the original job names.
do $$
declare i int; mins int; hh int; hdr text := $h$jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret'))$h$;
begin
  for i in 0..3 loop
    -- morning
    perform cron.schedule(case when i = 0 then 'scrape-jobs' else 'scrape-jobs-m' || i end, (30 + i * 5) || ' 3 * * *',
      format($c$select net.http_post(url := 'https://wsoahtpfjuihyyjorqwu.supabase.co/functions/v1/scrape-jobs', headers := %s, body := '{"windowHours": 15, "shards": 4, "shard": %s}'::jsonb, timeout_milliseconds := 150000);$c$, hdr, i));
    -- evening
    perform cron.schedule(case when i = 0 then 'scrape-jobs-evening' else 'scrape-jobs-e' || i end, (30 + i * 5) || ' 12 * * *',
      format($c$select net.http_post(url := 'https://wsoahtpfjuihyyjorqwu.supabase.co/functions/v1/scrape-jobs', headers := %s, body := '{"windowHours": 9, "shards": 4, "shard": %s}'::jsonb, timeout_milliseconds := 150000);$c$, hdr, i));
  end loop;
end $$;
