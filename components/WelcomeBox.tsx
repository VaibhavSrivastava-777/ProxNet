"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";

const DISMISSED_KEY = "proxnet-welcome-dismissed";
const LATER_KEY = "proxnet-welcome-later";

function readFlag(storage: Storage, key: string): boolean {
  try {
    return storage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeFlag(storage: Storage, key: string) {
  try {
    storage.setItem(key, "1");
  } catch {
    // Storage can be blocked. The box then shows again on the next load.
  }
}

function subscribe() {
  return () => {};
}

/** Hidden during server render; on the client, hidden if dismissed or postponed. */
function isHidden(): boolean {
  return readFlag(localStorage, DISMISSED_KEY) || readFlag(sessionStorage, LATER_KEY);
}

/**
 * Welcome card for signed-in users. Not a blocking modal, so it can sit
 * alongside the rest of the app.
 * - Incomplete profile: the intro with the two audience cards and a "Complete my profile" link.
 * - Complete profile: a short note with a "Find referrals" link instead.
 * - X closes it and it stays closed in this browser.
 * - "Maybe later" hides it for this browser session only.
 */
export function WelcomeBox({ profileComplete = false }: { profileComplete?: boolean }) {
  const storedHidden = useSyncExternalStore(subscribe, isHidden, () => true);
  const [closed, setClosed] = useState(false);
  const open = !storedHidden && !closed;

  if (!open) return null;

  function close() {
    writeFlag(localStorage, DISMISSED_KEY);
    setClosed(true);
  }

  function later() {
    writeFlag(sessionStorage, LATER_KEY);
    setClosed(true);
  }

  return (
    <div
      role="dialog"
      aria-label="Welcome to ProxNet"
      className="fixed inset-x-3 bottom-[calc(var(--bottom-nav-height)+12px)] z-[900] mx-auto max-w-md overflow-hidden rounded-2xl border border-[var(--color-border-light)] bg-[var(--color-surface)] p-5 shadow-xl sm:bottom-6 sm:right-6 sm:left-auto sm:mx-0"
    >
      <button
        type="button"
        onClick={close}
        aria-label="Close welcome message"
        className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full text-[var(--color-text-secondary)] hover:bg-[var(--color-border-light)]"
      >
        <span aria-hidden="true" className="text-lg leading-none">×</span>
      </button>

      {profileComplete ? (
        <>
          <span className="inline-block rounded-full bg-[var(--color-primary)]/10 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--color-primary)]">
            Your profile is ready
          </span>

          <h2 className="mt-3 pr-8 text-xl font-bold leading-tight text-[var(--color-text)]">
            Find your next referral.
          </h2>
          <p className="mt-1.5 text-sm text-[var(--color-text-secondary)]">
            Givers see your summary and skills. Look for candidates for your open role, or offer a referral
            to someone you know is a strong fit.
          </p>

          <div className="mt-4 flex items-center justify-between gap-3">
            <Link href="/referrals" onClick={close} className="btn btn-primary btn-sm rounded-full px-4">
              Find referrals
            </Link>
            <button
              type="button"
              onClick={later}
              className="text-sm font-medium text-[var(--color-text-secondary)] underline-offset-2 hover:underline"
            >
              Maybe later
            </button>
          </div>
        </>
      ) : (
        <>
          <span className="inline-block rounded-full bg-[var(--color-primary)]/10 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--color-primary)]">
            Welcome to ProxNet
          </span>

          <h2 className="mt-3 pr-8 text-xl font-bold leading-tight text-[var(--color-text)]">
            Referrals, minus the guesswork.
          </h2>
          <p className="mt-1.5 text-sm text-[var(--color-text-secondary)]">
            Verified insiders meet strong candidates, anonymously.
            <br />
            No cold messages. No blind referrals.
          </p>

          <div className="mt-4 flex flex-col gap-2.5">
            <div className="rounded-xl bg-[#EDE7FB] p-3 text-[#2D2350]">
              <p className="m-0 text-sm font-semibold">Looking for a job?</p>
              <p className="m-0 mt-1 text-[13px] leading-snug">
                Insiders at your target companies find you and send you an offer directly.
              </p>
            </div>
            <div className="rounded-xl bg-[#E3F5EA] p-3 text-[#143D25]">
              <p className="m-0 text-sm font-semibold">Can you refer?</p>
              <p className="m-0 mt-1 text-[13px] leading-snug">
                See candidates ranked by fit for your open role. Refer people likely to get hired, and make
                your company&apos;s referral bonus more likely.
              </p>
            </div>
          </div>

          <p className="mt-4 text-xs text-[var(--color-text-secondary)]">
            You stay anonymous until you choose to share your details.
          </p>

          <div className="mt-4 flex items-center justify-between gap-3">
            <Link
              href="/profile?complete=referrals"
              onClick={close}
              className="btn btn-primary btn-sm rounded-full px-4"
            >
              Complete my profile · 2 min
            </Link>
            <button
              type="button"
              onClick={later}
              className="text-sm font-medium text-[var(--color-text-secondary)] underline-offset-2 hover:underline"
            >
              Maybe later
            </button>
          </div>
        </>
      )}
    </div>
  );
}
