/**
 * Which notification emails (sent via Resend) are switched off.
 *
 * Suppressed: top-opportunity and job-opportunity emails, and reminder emails.
 * Still sent: referral, chat, question, and admin emails.
 *
 * Suppression applies to the fallback path too, so a user with no push
 * devices will not get these by email either. Remove an entry here to
 * turn that type back on.
 */

const SUPPRESSED_TYPES = new Set<string>([
  // Top / job opportunity
  "daily_top_3_jobs",
  "morning_job_brief",
  "top_3_jobs",
  "job_digest",
  "job_post_nearby",
  // Reminders
  "profile_reminder",
  "complete_profile",
  "enable_notifications",
  "push_enable_reminder",
  "chat_starter_reminder",
  "starter_reminder",
  "event_reminder",
]);

const SUPPRESSED_PREFIXES = ["job_match", "daily_engagement"];

export function isEmailSuppressed(notifType: string, title?: string | null, body?: string | null): boolean {
  if (SUPPRESSED_TYPES.has(notifType)) return true;
  if (SUPPRESSED_PREFIXES.some((p) => notifType.startsWith(p))) return true;
  // Top-opportunity messages sent under other type names
  const text = `${title ?? ""} ${body ?? ""}`.toLowerCase();
  return text.includes("top 3");
}
