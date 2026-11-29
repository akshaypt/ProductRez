-- Adzuna gets its own job, apart from the other collector runs: noon IST (06:30 UTC) on weekdays, one India call (see feed_calls).
-- The 9:00 AM run goes back to the boards and open feeds only, so nothing else depends on Adzuna.
select cron.alter_job((select jobid from cron.job where jobname = 'scrape-jobs'), command := $cmd$
  select net.http_post(
    url := 'https://wsoahtpfjuihyyjorqwu.supabase.co/functions/v1/scrape-jobs',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body := '{"windowHours": 15}'::jsonb,
    timeout_milliseconds := 120000
  );
$cmd$);

select cron.schedule('scrape-adzuna', '30 6 * * 1-5', $cmd$
  select net.http_post(
    url := 'https://wsoahtpfjuihyyjorqwu.supabase.co/functions/v1/scrape-jobs',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body := '{"adzunaOnly": true}'::jsonb,
    timeout_milliseconds := 60000
  );
$cmd$);
