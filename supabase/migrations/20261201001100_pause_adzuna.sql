-- Adzuna is paused: its noon job is switched off. Nothing else depended on it. Roles it already added age out within 72 hours.
-- To resume: select cron.alter_job((select jobid from cron.job where jobname = 'scrape-adzuna'), active := true);
select cron.alter_job((select jobid from cron.job where jobname = 'scrape-adzuna'), active := false);
