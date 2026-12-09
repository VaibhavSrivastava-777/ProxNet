-- "Notify me" when someone verified joins a company (UX review section 5: "N more joining soon, notify me").
-- Safe to re-run.
CREATE TABLE IF NOT EXISTS public.company_interest (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  company_key TEXT NOT NULL,
  company TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, company_key)
);
CREATE INDEX IF NOT EXISTS company_interest_key_idx ON public.company_interest (company_key);
ALTER TABLE public.company_interest ENABLE ROW LEVEL SECURITY;
