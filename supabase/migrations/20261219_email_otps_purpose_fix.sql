-- Fix: "Could not create a code" when verifying a work email.
-- email_otps.purpose already existed with CHECK (purpose IN ('work_email')) and default 'work_email',
-- so the earlier ADD COLUMN IF NOT EXISTS did nothing and the app's values 'work' and 'former' are rejected.
DO $$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.email_otps'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) ILIKE '%purpose%'
  LOOP
    EXECUTE format('ALTER TABLE public.email_otps DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

UPDATE public.email_otps SET purpose = 'work' WHERE purpose = 'work_email';
ALTER TABLE public.email_otps ALTER COLUMN purpose SET DEFAULT 'work';
ALTER TABLE public.email_otps ADD CONSTRAINT email_otps_purpose_check CHECK (purpose IN ('work', 'former'));
