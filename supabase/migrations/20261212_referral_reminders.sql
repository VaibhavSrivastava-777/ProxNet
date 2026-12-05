-- Tracks when the profile-completion reminder email was last sent, so each professional gets at most one
-- every 7 days from the admin tool.

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS referral_reminder_sent_at TIMESTAMPTZ;
