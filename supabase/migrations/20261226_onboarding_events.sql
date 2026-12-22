-- Which step of work-email verification people reach, and what stops them. Holds no email address,
-- code or typed text: only the step name and a short reason such as "personal_email".
-- Safe to run more than once. The app works without it; steps are just not counted.
CREATE TABLE IF NOT EXISTS public.onboarding_events (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  step TEXT NOT NULL CHECK (char_length(step) <= 40),
  detail TEXT CHECK (char_length(detail) <= 40),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_onboarding_events_created ON public.onboarding_events (created_at);
CREATE INDEX IF NOT EXISTS idx_onboarding_events_user ON public.onboarding_events (user_id, created_at DESC);

-- Server-side access only (service role).
ALTER TABLE public.onboarding_events ENABLE ROW LEVEL SECURITY;

NOTIFY pgrst, 'reload schema';
