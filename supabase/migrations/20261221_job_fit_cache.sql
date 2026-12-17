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
