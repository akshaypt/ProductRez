-- The collector now picks up only roles posted in the last 9 hours, so roles from earlier runs are not re-read.
-- It reports which stored roles are still open on each board, and finish_scrape() closes the ones that disappeared.
create or replace function public.touch_jobs(p_ids text[], p_now timestamptz)
returns integer
language plpgsql security definer set search_path = public
as $$
declare n integer;
begin
  update public.jobs set last_seen_at = p_now where id = any(p_ids) and last_seen_at < p_now;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.touch_jobs(text[], timestamptz) from public, anon, authenticated;
grant execute on function public.touch_jobs(text[], timestamptz) to service_role;
