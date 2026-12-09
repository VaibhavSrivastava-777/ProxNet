-- UX roadmap (section 8 items 10, 11, 14, 15, 16-17, 19, 20; section 11 between-jobs path).
-- Safe to re-run: every statement uses IF NOT EXISTS.

-- 1. Seeker and professional profile fields (all optional).
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS employment_status TEXT
    CHECK (employment_status IN ('employed', 'between_jobs')),
  ADD COLUMN IF NOT EXISTS last_employer TEXT,
  ADD COLUMN IF NOT EXISTS last_employer_ended_on DATE,
  ADD COLUMN IF NOT EXISTS current_role_started_on DATE,
  ADD COLUMN IF NOT EXISTS target_roles TEXT[],
  ADD COLUMN IF NOT EXISTS notice_period TEXT
    CHECK (notice_period IN ('immediate', '15', '30', '60', '90')),
  ADD COLUMN IF NOT EXISTS actively_looking_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS former_employee_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS former_employer_domain TEXT,
  ADD COLUMN IF NOT EXISTS last_active_at TIMESTAMPTZ;

-- 2. Former-employee codes share email_otps with work-email codes. "purpose" keeps them apart.
ALTER TABLE public.email_otps
  ADD COLUMN IF NOT EXISTS purpose TEXT NOT NULL DEFAULT 'work';

-- 3. Cached role embedding per scraped job, for the Matches feed (computed lazily).
ALTER TABLE public.scraped_jobs
  ADD COLUMN IF NOT EXISTS role_embedding JSONB;

-- 4. Vouches: a verified professional confirms they worked with a seeker.
CREATE TABLE IF NOT EXISTS public.referral_vouches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  voucher_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  seeker_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  company TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (voucher_id, seeker_id)
);
CREATE INDEX IF NOT EXISTS referral_vouches_seeker_idx ON public.referral_vouches (seeker_id);
CREATE INDEX IF NOT EXISTS referral_vouches_voucher_idx ON public.referral_vouches (voucher_id, created_at);
ALTER TABLE public.referral_vouches ENABLE ROW LEVEL SECURITY;

-- 5. Response-rate and weekly-cap queries.
CREATE INDEX IF NOT EXISTS referral_requests_giver_created_idx ON public.referral_requests (giver_id, created_at);
