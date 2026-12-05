-- "Open to referrals" is on by default for new and existing professionals.
-- Users can still turn it off in their profile. Turning it on again still needs a resume or About text
-- (enforced in app/api/profile/route.ts).

ALTER TABLE public.users
  ALTER COLUMN open_to_referrals SET DEFAULT TRUE;

UPDATE public.users
SET open_to_referrals = TRUE
WHERE open_to_referrals = FALSE;
