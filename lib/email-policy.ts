/**
 * Email policy: only referral notifications are sent by email.
 * Everything else (jobs, digests, chat, reminders, events, questions) stays in-app and push.
 * Emails always go to the address the user signed in with (users.email), never to work_email.
 */
export function isReferralEmailType(notifType: string): boolean {
  return notifType === "referral" || notifType.startsWith("referral_");
}
