-- Work-email verification.
-- A professional is "verified" when a one-time code sent to an address on their
-- company's domain has been entered. Only verified professionals can accept referrals.

-- 1. Verification fields on users
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS work_email TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS work_email_verified_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS work_email_domain TEXT;

-- One verified work email belongs to one account only.
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_verified_work_email
  ON public.users (lower(work_email))
  WHERE work_email_verified_at IS NOT NULL;

-- 2. Company domain (set when the first professional from that domain verifies)
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS domain TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_companies_domain
  ON public.companies (lower(domain))
  WHERE domain IS NOT NULL;

-- 3. One-time codes. Only a keyed hash of the code is stored.
CREATE TABLE IF NOT EXISTS public.email_otps (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  purpose TEXT NOT NULL DEFAULT 'work_email' CHECK (purpose IN ('work_email')),
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
  consumed_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_email_otps_user ON public.email_otps(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_email_otps_email ON public.email_otps(lower(email), created_at DESC);

-- Server-side access only (service role).
ALTER TABLE public.email_otps ENABLE ROW LEVEL SECURITY;
