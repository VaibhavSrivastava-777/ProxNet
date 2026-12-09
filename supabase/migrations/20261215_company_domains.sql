-- Logos (UX review section 7, roadmap item 6): backfill companies.domain from verified work emails.
-- Only fills companies with no domain yet. Free-mail domains are skipped. Safe to re-run.
UPDATE public.companies c
SET domain = src.domain
FROM (
  SELECT DISTINCT ON (lower(u.company))
    lower(u.company) AS name_key,
    lower(u.work_email_domain) AS domain
  FROM public.users u
  WHERE u.work_email_verified_at IS NOT NULL
    AND u.work_email_domain IS NOT NULL
    AND u.company IS NOT NULL
    AND lower(u.work_email_domain) NOT IN (
      'gmail.com', 'googlemail.com', 'yahoo.com', 'yahoo.co.in', 'yahoo.in', 'outlook.com', 'hotmail.com',
      'live.com', 'msn.com', 'icloud.com', 'me.com', 'mac.com', 'aol.com', 'proton.me', 'protonmail.com',
      'rediffmail.com', 'zoho.com', 'gmx.com', 'mail.com', 'yandex.com', 'tutanota.com', 'qq.com'
    )
  ORDER BY lower(u.company), u.work_email_verified_at DESC
) src
WHERE c.domain IS NULL
  AND c.name_key = src.name_key;
