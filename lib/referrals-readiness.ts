import { isWorkEmailFresh } from "@/lib/work-email-freshness";

/**
 * What a professional needs on their profile before a referral can work (summary, resume, verified company).
 * Shared by the readiness API (popup and in-app notification) and kept pure so it is easy to test.
 */

export type ReadinessGap = { key: "role" | "company" | "summary" | "resume"; label: string };

export function referralReadinessGaps(user: {
  employment_status?: string | null;
  job_title?: string | null;
  work_email_verified_at?: string | null;
  professional_bio?: string | null;
  about?: string | null;
  resume_url?: string | null;
  resume_text?: string | null;
}): ReadinessGap[] {
  const gaps: ReadinessGap[] = [];
  if (!user.job_title?.trim()) gaps.push({ key: "role", label: "Your current role" });
  // Between jobs: no work email is needed, so no company gap (UX review section 11).
  const betweenJobs = user.employment_status === "between_jobs";
  if (!betweenJobs && !isWorkEmailFresh(user.work_email_verified_at)) {
    gaps.push({ key: "company", label: "A verified work email (confirms your company)" });
  }
  if (!(user.professional_bio?.trim() || user.about?.trim())) {
    gaps.push({ key: "summary", label: "A professional summary (About or bio)" });
  }
  if (!(user.resume_url || user.resume_text?.trim())) gaps.push({ key: "resume", label: "A resume" });
  return gaps;
}

export const READINESS_NOTIFICATION_URL = "/profile?complete=referrals";
