-- Phase 1 (PRD v2): giver-initiated referral offers.
-- A giver invites an open-to-referrals seeker for a role. The seeker accepts or declines.
-- Offers reuse referral_requests; seeker_id is the candidate, giver_id is the offering professional.

ALTER TABLE public.referral_requests
  ADD COLUMN IF NOT EXISTS direction TEXT NOT NULL DEFAULT 'seeker_initiated'
    CHECK (direction IN ('seeker_initiated', 'giver_initiated')),
  ADD COLUMN IF NOT EXISTS role_title TEXT,
  ADD COLUMN IF NOT EXISTS note TEXT;

ALTER TABLE public.referral_requests DROP CONSTRAINT IF EXISTS referral_requests_status_check;
ALTER TABLE public.referral_requests
  ADD CONSTRAINT referral_requests_status_check
  CHECK (status IN ('requested', 'declined', 'accepted', 'referral_posted', 'completed', 'expired', 'offered'));

-- One pending offer per giver, candidate and role. Protects against double-clicks and duplicates.
CREATE UNIQUE INDEX IF NOT EXISTS referral_one_open_offer
  ON public.referral_requests (giver_id, seeker_id, lower(trim(role_title)))
  WHERE status = 'offered';

-- Supports the daily offer cap per giver.
CREATE INDEX IF NOT EXISTS idx_referral_requests_giver_offers
  ON public.referral_requests (giver_id, created_at)
  WHERE direction = 'giver_initiated';
