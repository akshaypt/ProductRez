-- Two collector runs with different look-back windows (pg_cron is UTC):
--   9:00 AM IST (03:30 UTC): roles posted in the last 15 hours, which covers the gap since the 6:00 PM run
--   6:00 PM IST (12:30 UTC): roles posted in the last 9 hours, since the morning run
select cron.alter_job((select jobid from cron.job where jobname = 'scrape-jobs'), schedule := '30 3 * * *', command := $cmd$
  select net.http_post(
    url := 'https://wsoahtpfjuihyyjorqwu.supabase.co/functions/v1/scrape-jobs',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body := '{"windowHours": 15}'::jsonb,
    timeout_milliseconds := 120000
  );
$cmd$);

select cron.schedule('scrape-jobs-evening', '30 12 * * *', $cmd$
  select net.http_post(
    url := 'https://wsoahtpfjuihyyjorqwu.supabase.co/functions/v1/scrape-jobs',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body := '{"windowHours": 9}'::jsonb,
    timeout_milliseconds := 120000
  );
$cmd$);
