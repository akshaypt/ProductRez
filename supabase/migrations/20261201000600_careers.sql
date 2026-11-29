-- Company careers pages that publish schema.org JobPosting data can be read like a job board.
alter table public.tracked_companies drop constraint if exists tracked_companies_ats_check;
alter table public.tracked_companies add constraint tracked_companies_ats_check
  check (ats in ('greenhouse', 'lever', 'ashby', 'workable', 'smartrecruiters', 'recruitee', 'workday', 'careers'));
