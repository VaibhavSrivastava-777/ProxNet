-- Anonymous professional summary and a ranking embedding built from it (referrals only).
-- The existing users.embedding (used by matching) is unchanged.

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS anonymous_summary TEXT,
  ADD COLUMN IF NOT EXISTS anonymous_summary_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS referral_embedding JSONB;
