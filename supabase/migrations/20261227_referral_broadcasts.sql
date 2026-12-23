-- Anonymous broadcasts: a seeker lets AI ask verified professionals for referrals on their behalf.
-- Safe to run more than once.
CREATE TABLE IF NOT EXISTS public.referral_broadcasts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seeker_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'stopped', 'expired')),
  -- Companies that must never see it: the current employer, and any the seeker adds.
  hidden_companies TEXT[] NOT NULL DEFAULT '{}',
  -- "Open to referrals" as it was before, put back when the broadcast ends.
  was_open BOOLEAN NOT NULL DEFAULT false,
  jobs_checked INTEGER NOT NULL DEFAULT 0,
  jobs_passed INTEGER NOT NULL DEFAULT 0,
  last_run_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_referral_broadcasts_one_active
  ON public.referral_broadcasts (seeker_id) WHERE status = 'active';

ALTER TABLE public.referral_requests
  ADD COLUMN IF NOT EXISTS broadcast_id UUID REFERENCES public.referral_broadcasts(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_referral_requests_broadcast
  ON public.referral_requests (giver_id, created_at) WHERE broadcast_id IS NOT NULL;

-- Server-side access only (service role).
ALTER TABLE public.referral_broadcasts ENABLE ROW LEVEL SECURITY;

NOTIFY pgrst, 'reload schema';
