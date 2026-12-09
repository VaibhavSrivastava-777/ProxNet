-- PRD v2.1 gaps: between-jobs seekers can choose to show their name to verified professionals
-- before an offer is accepted (H9). Safe to re-run.
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS show_name_to_verified BOOLEAN NOT NULL DEFAULT FALSE;
