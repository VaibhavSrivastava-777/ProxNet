"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { WORK_CODE_ADDRESS_KEY } from "@/lib/onboarding-track";

type Gap = { key: string; label: string };

const CHECKED_KEY = "referral_readiness_checked";

/**
 * Shown once per browser session after sign-in when the profile is missing what referrals need
 * (summary, resume, verified company). The API also writes an in-app notification for the same gap.
 */
/** Places where a pop-up would cover what the person came to do: their profile, a chat, or typing a code. */
function wouldInterrupt(): boolean {
  if (/^\/(profile|jobs\/chat|login)/.test(window.location.pathname)) return true;
  try {
    return localStorage.getItem(WORK_CODE_ADDRESS_KEY) !== null;
  } catch {
    return false;
  }
}

export function ReferralReadinessPrompt() {
  const [gaps, setGaps] = useState<Gap[] | null>(null);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(CHECKED_KEY)) return;
    } catch {
      // Storage can be blocked. The prompt then shows on each load, which is acceptable.
    }
    let cancelled = false;
    fetch("/api/referrals/readiness", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (cancelled || !json || wouldInterrupt()) return;
        try {
          sessionStorage.setItem(CHECKED_KEY, "1");
        } catch {
          // ignore
        }
        if (!json.complete && Array.isArray(json.gaps) && json.gaps.length > 0) setGaps(json.gaps);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  if (!gaps) return null;

  return (
    <div className="fixed inset-0 z-[2000] flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" onClick={() => setGaps(null)}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Complete your profile"
        className="card flex max-h-[85vh] w-full flex-col gap-3 overflow-y-auto rounded-b-none p-5 sm:max-w-md sm:rounded-b-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="m-0 text-base font-semibold">Complete your profile to send and get referrals</h2>
        <p className="m-0 text-sm text-[var(--color-text-secondary)]">
          Givers decide from your summary, skills and resume. Add what is missing:
        </p>
        <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-sm">
          {gaps.map((g) => (
            <li key={g.key}>{g.label}</li>
          ))}
        </ul>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={() => setGaps(null)} className="btn btn-secondary btn-sm">
            Later
          </button>
          <Link href="/profile?complete=referrals" className="btn btn-primary btn-sm" onClick={() => setGaps(null)}>
            Complete profile
          </Link>
        </div>
      </div>
    </div>
  );
}
