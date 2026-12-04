-- Nudges and mute for referral requests (PRD v2, E4).
-- nudged_stages records each reminder already sent, so a stage fires at most once per request.
-- nudges_muted_by lists the users who turned reminders off for this request.

ALTER TABLE public.referral_requests
  ADD COLUMN IF NOT EXISTS nudged_stages TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS nudges_muted_by UUID[] NOT NULL DEFAULT '{}';
