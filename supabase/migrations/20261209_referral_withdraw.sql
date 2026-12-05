-- Either side can withdraw a referral request or offer that is still open (PRD v2, follow-up to E4).
-- "withdrawn" is not one of the statuses in the one-active-referral-per-company index,
-- so withdrawing releases the seeker's slot at that company.

ALTER TABLE public.referral_requests DROP CONSTRAINT IF EXISTS referral_requests_status_check;
ALTER TABLE public.referral_requests
  ADD CONSTRAINT referral_requests_status_check
  CHECK (status IN ('requested', 'declined', 'accepted', 'referral_posted', 'completed', 'expired', 'offered', 'withdrawn'));
