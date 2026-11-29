-- The collector can now read four more kinds of company job board (Workable, SmartRecruiters, Recruitee, Workday).
alter table public.tracked_companies drop constraint if exists tracked_companies_ats_check;
alter table public.tracked_companies add constraint tracked_companies_ats_check
  check (ats in ('greenhouse', 'lever', 'ashby', 'workable', 'smartrecruiters', 'recruitee', 'workday'));
