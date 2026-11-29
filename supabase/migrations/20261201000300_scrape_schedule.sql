-- Collect new jobs twice a day at 9:00 AM and 6:00 PM IST (pg_cron runs in UTC: 03:30 and 12:30).
select cron.alter_job((select jobid from cron.job where jobname = 'scrape-jobs'), schedule := '30 3,12 * * *');
