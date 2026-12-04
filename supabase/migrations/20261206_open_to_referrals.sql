-- "Open to referrals" (PRD v2, story A2). Off by default: a seeker is only
-- discoverable to givers after they turn it on. Existing users stay off.

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS open_to_referrals BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_users_open_to_referrals
  ON public.users(open_to_referrals)
  WHERE open_to_referrals = TRUE;
