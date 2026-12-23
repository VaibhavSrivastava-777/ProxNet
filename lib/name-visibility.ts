import { redactIdentifiers } from "@/lib/referrals-card";

/**
 * Names are hidden by default. Someone else sees a member's name only when that member turned on
 * "Show my name on ProxNet" (visibility.showName === true), or once a referral between the two is accepted.
 *
 * Use publicName() for any name sent to another member. Null means "hidden": show the job title instead.
 */
export type NameVisibilitySource = {
  full_name?: string | null;
  visibility?: { showName?: boolean } | null;
};

export function showsNameToOthers(user: NameVisibilitySource | null | undefined): boolean {
  return user?.visibility?.showName === true;
}

export function publicName(user: NameVisibilitySource | null | undefined): string | null {
  if (!user || !showsNameToOthers(user)) return null;
  return user.full_name?.trim() || null;
}

/** Removes a hidden name from text written about the member, such as a summary taken from their resume. */
export function withoutHiddenName(text: string, user: NameVisibilitySource | null | undefined): string {
  if (!user?.full_name || showsNameToOthers(user)) return text;
  // Short parts ("Dev", "Raj") double as ordinary words, so only the full name and longer parts are removed.
  const parts = user.full_name.trim().split(/\s+/).filter((p) => p.length >= 4);
  return redactIdentifiers(text, [user.full_name, ...parts]);
}

/** Statuses in which both people of a referral know who the other is. */
const REVEALED = ["accepted", "referral_posted", "completed"];

export function referralRevealsNames(r: { status: string; accepted_at?: string | null }): boolean {
  return !!r.accepted_at || REVEALED.includes(r.status);
}
