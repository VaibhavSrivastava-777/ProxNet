"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

/**
 * One line on the seeker page, shown only while target roles or notice period are missing.
 * The form itself lives under Edit profile, so it does not take space here once filled in.
 */
export function ReferralDetailsPrompt() {
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/referrals/preferences", { cache: "no-store" })
      .then((r) => r.json())
      .then((j: { preferences: { target_roles: string[] | null; notice_period: string | null } | null }) => {
        const p = j.preferences;
        if (!cancelled && p) setMissing(!(p.target_roles && p.target_roles.length > 0) || !p.notice_period);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  if (!missing) return null;

  return (
    <Link
      href="/profile?edit=1&focus=referral-details"
      className="card flex items-center justify-between gap-3 p-3 text-sm no-underline"
    >
      <span className="min-w-0 text-[var(--color-text)]">Add your target roles and notice period so professionals can offer you referrals.</span>
      <span className="shrink-0 font-semibold text-[var(--color-primary)]">Add</span>
    </Link>
  );
}
