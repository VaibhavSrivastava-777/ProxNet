/**
 * A work-email verification is trusted for 90 days. After that it "lapses":
 * the professional keeps their account but loses verified-only access until
 * they re-verify with the same company domain, or mark that they have left.
 */
export const WORK_EMAIL_REVERIFY_DAYS = 90;

const DAY_MS = 24 * 60 * 60 * 1000;

export function isWorkEmailFresh(verifiedAt: string | null | undefined, now: number = Date.now()): boolean {
  if (!verifiedAt) return false;
  const at = Date.parse(verifiedAt);
  if (Number.isNaN(at)) return false;
  return now - at < WORK_EMAIL_REVERIFY_DAYS * DAY_MS;
}
