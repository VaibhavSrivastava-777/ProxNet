-- Portfolio link and self-written summary. Safe to run more than once.
-- Until it is run, the profile page works but does not offer the portfolio field.
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS portfolio_url TEXT,
  -- What AI found on that page (skills and kinds of work, no names). Used for fit, never shown to anyone.
  ADD COLUMN IF NOT EXISTS portfolio_notes TEXT,
  -- When the page was last sent for reading.
  ADD COLUMN IF NOT EXISTS portfolio_read_at TIMESTAMPTZ,
  -- Set when the person wrote their own summary, so AI does not replace it.
  ADD COLUMN IF NOT EXISTS summary_edited_at TIMESTAMPTZ;

NOTIFY pgrst, 'reload schema';
