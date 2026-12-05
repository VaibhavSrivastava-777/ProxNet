-- One-off cleanup: earlier scraper and profile code wrote guessed career URLs
-- (https://www.<company>.com/careers) for companies with no discovered ATS.
-- Those URLs are often wrong. Reset only those auto-written rows to unmapped,
-- so an admin can enter the real career URL. Admin-entered URLs are not touched.
--
-- Dry run first (optional):
--   SELECT id, company_name, board_token_or_url
--   FROM public.company_ats_config
--   WHERE provider = 'custom'
--     AND board_token_or_url ~ '^https://www\.[a-z0-9]+\.com/careers$'
--     AND scrape_notes IN ('Pioneer company pending career portal mapping',
--                          'Pioneer company pending direct career portal');

UPDATE public.company_ats_config
SET provider = 'none',
    board_token_or_url = 'none',
    scrape_notes = 'Guessed careers URL cleared; admin to add the real careers URL'
WHERE provider = 'custom'
  AND board_token_or_url ~ '^https://www\.[a-z0-9]+\.com/careers$'
  AND scrape_notes IN (
    'Pioneer company pending career portal mapping',
    'Pioneer company pending direct career portal'
  );
