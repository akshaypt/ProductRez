-- The job description is up to 6 KB, so the list does not carry it. The app asks for one when a person opens a role.
-- Same rule as the jobs list: paid accounts only, active roles inside the two-week window.
create or replace function public.get_job_description(p_id text)
returns text
language sql stable security definer set search_path = public
as $$
  select j.description from public.jobs j
  where j.id = p_id and j.is_active and public.has_access(auth.uid())
    and coalesce(j.posted_at, j.first_seen_at) >= now() - interval '14 days';
$$;
revoke all on function public.get_job_description(text) from public, anon;
grant execute on function public.get_job_description(text) to authenticated;
