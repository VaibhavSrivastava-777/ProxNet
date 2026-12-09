/**
 * Seeker trust ladder (UX review section 11). Every rung is a positive label.
 * "Unverified" is never shown for a seeker.
 */
export type TrustRung = { rung: 1 | 2 | 3 | 4; label: string };

export function seekerTrustRung(input: {
  hasResume: boolean;
  hasLastEmployer: boolean;
  /** Company name of one verified professional who vouched for the seeker, if any. */
  voucherCompany: string | null;
  formerEmployeeVerified: boolean;
}): TrustRung {
  if (input.formerEmployeeVerified) return { rung: 4, label: "Verified former employee" };
  if (input.voucherCompany) return { rung: 3, label: `Vouched by a ${input.voucherCompany} professional` };
  if (input.hasResume && input.hasLastEmployer) return { rung: 2, label: "Profile complete" };
  return { rung: 1, label: "Member" };
}

/** Pending requests a seeker may hold at once until they have a resume or a vouch. */
export const UNLABELLED_SEEKER_PENDING_CAP = 3;
