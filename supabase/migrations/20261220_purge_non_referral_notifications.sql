-- ProxNet is referrals-only. Remove stored in-app notifications left over from job alerts and
-- digests so they stop showing in the notification center. Referral and chat rows are untouched.
delete from public.in_app_notifications
where title ~* '(job match|% match|top 3|top three|job brief|jobs? digest|weekly digest|new jobs?|insider)'
   or url ~* '^/(jobs|proximity)';
