-- Apply all pending ProxNet migrations in one run (2026-12).
-- Covers: open_to_referrals, referral offers, nudges, withdraw.
-- Runs in one transaction: if any part fails, nothing is applied.
-- Safe to re-run: every statement uses IF NOT EXISTS, IF EXISTS, or replaces a constraint.

BEGIN;

-- ===== 20261206_open_to_referrals.sql =====
-- "Open to referrals" (PRD v2, story A2). Off by default: a seeker is only
-- discoverable to givers after they turn it on. Existing users stay off.

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS open_to_referrals BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_users_open_to_referrals
  ON public.users(open_to_referrals)
  WHERE open_to_referrals = TRUE;

-- ===== 20261207_referral_offers.sql =====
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

-- ===== 20261208_referral_nudges.sql =====
-- Nudges and mute for referral requests (PRD v2, E4).
-- nudged_stages records each reminder already sent, so a stage fires at most once per request.
-- nudges_muted_by lists the users who turned reminders off for this request.

ALTER TABLE public.referral_requests
  ADD COLUMN IF NOT EXISTS nudged_stages TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS nudges_muted_by UUID[] NOT NULL DEFAULT '{}';

-- ===== 20261209_referral_withdraw.sql =====
-- Either side can withdraw a referral request or offer that is still open (PRD v2, follow-up to E4).
-- "withdrawn" is not one of the statuses in the one-active-referral-per-company index,
-- so withdrawing releases the seeker's slot at that company.

ALTER TABLE public.referral_requests DROP CONSTRAINT IF EXISTS referral_requests_status_check;
ALTER TABLE public.referral_requests
  ADD CONSTRAINT referral_requests_status_check
  CHECK (status IN ('requested', 'declined', 'accepted', 'referral_posted', 'completed', 'expired', 'offered', 'withdrawn'));

COMMIT;
