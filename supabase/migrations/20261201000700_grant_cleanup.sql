-- The collector's clean-up steps (close roles that left the board, delete roles past 72 hours) were never granted to the service role,
-- so they failed silently. Grant them; they stay closed to everyone else.
grant execute on function public.finish_scrape(text[], timestamptz) to service_role;
grant execute on function public.purge_stale_jobs() to service_role;
