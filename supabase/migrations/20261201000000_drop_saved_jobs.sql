-- Saving jobs was removed from the app: the Jobs page is a feed only, and job rows are deleted after two weeks.
-- The table held no rows, so nothing is lost.
drop table if exists public.saved_jobs;
