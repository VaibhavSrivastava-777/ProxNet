-- 1. A seeker may have more than one referral at the same company.
-- 2. What the referrer sees with a request: the job asked about, and how well the seeker fits.
-- Safe to run more than once.
drop index if exists public.referral_one_active_per_company;

alter table public.referral_requests add column if not exists context jsonb;

notify pgrst, 'reload schema';
