-- ===== 20261220_purge_non_referral_notifications.sql =====
-- ProxNet is referrals-only. Remove stored in-app notifications left over from job alerts and
-- digests so they stop showing in the notification center. Referral and chat rows are untouched.
delete from public.in_app_notifications
where title ~* '(job match|% match|top 3|top three|job brief|jobs? digest|weekly digest|new jobs?|insider)'
   or url ~* '^/(jobs|proximity)';


-- ===== 20261221_job_fit_cache.sql =====
-- Cached Suggested-jobs fit scores, so the same profile and posting are not re-scored on every page load or server restart.
-- A row is reused only while the profile and the posting are unchanged (profile_hash, job_hash) and for 7 days.

CREATE TABLE IF NOT EXISTS public.job_fit_cache (
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  job_id UUID NOT NULL REFERENCES public.scraped_jobs(id) ON DELETE CASCADE,
  profile_hash TEXT NOT NULL,
  job_hash TEXT NOT NULL,
  score INTEGER NOT NULL,
  label TEXT NOT NULL,
  reason TEXT NOT NULL,
  skills JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, job_id)
);

CREATE INDEX IF NOT EXISTS job_fit_cache_created_idx ON public.job_fit_cache (created_at);

-- Server-side access only (service role).
ALTER TABLE public.job_fit_cache ENABLE ROW LEVEL SECURITY;


-- ===== 20261222_job_first_seen.sql =====
-- First time the scraper saw each posting. Used to age out undated postings:
-- careers pages often show no posting date, and purging them at 30 days would
-- otherwise let the same old job re-enter as "new" on the next scrape.
create table if not exists public.job_first_seen (
  company_key text not null,
  url_key text not null,
  first_seen_at timestamptz not null default now(),
  primary key (company_key, url_key)
);

alter table public.job_first_seen enable row level security;
-- No policies: only the service role (scrapers) reads and writes this table.


