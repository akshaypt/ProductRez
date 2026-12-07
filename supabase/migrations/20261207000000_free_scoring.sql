-- The resume score is free forever: every signed-in account can score as often as it likes.
-- consume_score stays so the edge function's call keeps working; it no longer limits anyone.
create or replace function public.consume_score(p_user uuid)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  return p_user is not null;
end;
$$;
