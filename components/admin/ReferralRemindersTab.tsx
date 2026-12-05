"use client";

import { useCallback, useEffect, useState } from "react";
import { referralReminderEmail, REMINDER_COOLDOWN_DAYS } from "@/lib/referral-reminder-email";

const BATCH = 50;

/** The email as a professional will see it, with a sample name and the most common gaps. */
const SAMPLE = referralReminderEmail({
  firstName: "Priya",
  gaps: [
    { key: "company", label: "" },
    { key: "summary", label: "" },
    { key: "resume", label: "" },
  ],
  profileUrl: "https://proxnet.in/profile?complete=referrals",
});

export function ReferralRemindersTab() {
  const [eligible, setEligible] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ sent: number; failed: number } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);

  const loadCount = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/referral-reminders", { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Could not load recipients.");
      setEligible(json.eligible ?? 0);
    } catch (err: unknown) {
      setError((err instanceof Error && err.message) || "Could not load recipients.");
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/referral-reminders", { cache: "no-store" })
      .then((res) => res.json().then((json) => ({ ok: res.ok, json })))
      .then(({ ok, json }) => {
        if (cancelled) return;
        if (!ok) throw new Error(json.error || "Could not load recipients.");
        setEligible(json.eligible ?? 0);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError((err instanceof Error && err.message) || "Could not load recipients.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const sendBatch = async (body: Record<string, unknown>) => {
    const res = await fetch("/api/admin/referral-reminders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || "Sending failed.");
    return json as { sent?: number; failed?: number; remaining?: number; done?: boolean; wouldSend?: number };
  };

  const sendNext = async () => {
    if (!window.confirm(`Send the profile reminder to up to ${BATCH} professionals now?`)) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const r = await sendBatch({ limit: BATCH });
      setProgress({ sent: r.sent ?? 0, failed: r.failed ?? 0 });
      setMessage(`Sent ${r.sent ?? 0}${r.failed ? `, failed ${r.failed}` : ""}. ${r.remaining ?? 0} still eligible.`);
      await loadCount();
    } catch (err: unknown) {
      setError((err instanceof Error && err.message) || "Sending failed.");
    } finally {
      setBusy(false);
    }
  };

  const sendAll = async () => {
    const total = eligible ?? 0;
    if (total === 0) return;
    if (!window.confirm(`Send the profile reminder to all ${total} eligible professionals, in batches of ${BATCH}?`)) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    let sent = 0;
    let failed = 0;
    try {
      // Each batch excludes people reminded in earlier batches. Stop when a batch sends nothing.
      for (let guard = 0; guard < 200; guard++) {
        const r = await sendBatch({ limit: BATCH });
        sent += r.sent ?? 0;
        failed += r.failed ?? 0;
        setProgress({ sent, failed });
        if (r.done || (r.sent ?? 0) === 0) break;
      }
      setMessage(`Finished. Sent ${sent}${failed ? `, failed ${failed}` : ""}.`);
      await loadCount();
    } catch (err: unknown) {
      setError((err instanceof Error && err.message) || "Sending stopped.");
      await loadCount();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h2 className="text-base font-bold text-[var(--color-text-primary)] m-0">Profile reminders</h2>
        <p className="text-xs text-[var(--color-text-secondary)] mt-1 m-0">
          Emails professionals whose profiles are missing what referrals need. Each person is emailed at most once every{" "}
          {REMINDER_COOLDOWN_DAYS} days, and never with another person&apos;s details.
        </p>
      </div>

      <div className="card flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 p-5">
        <div>
          <div className="text-xs font-bold text-[var(--color-text-tertiary)] uppercase tracking-wider">Eligible now</div>
          <div className="text-3xl font-extrabold text-[var(--color-text-primary)] mt-1">{eligible ?? "—"}</div>
          <div className="text-xs text-[var(--color-text-secondary)] mt-1">
            Active professionals with a missing requirement and no reminder in the last {REMINDER_COOLDOWN_DAYS} days.
          </div>
        </div>
        <div className="flex flex-col sm:items-end gap-2">
          <button
            type="button"
            onClick={sendNext}
            disabled={busy || !eligible}
            className="btn btn-primary btn-sm"
          >
            {busy ? "Sending…" : `Send next ${Math.min(BATCH, eligible ?? BATCH)}`}
          </button>
          <button
            type="button"
            onClick={sendAll}
            disabled={busy || !eligible}
            className="btn btn-secondary btn-sm"
          >
            Send to all eligible
          </button>
        </div>
      </div>

      {progress && busy && (
        <p className="m-0 text-sm text-[var(--color-text-secondary)]">
          Progress: sent {progress.sent}{progress.failed ? `, failed ${progress.failed}` : ""}…
        </p>
      )}
      {message && <p className="m-0 text-sm text-emerald-600">{message}</p>}
      {error && <p className="m-0 text-sm text-red-600 dark:text-red-400">{error}</p>}

      <div className="card flex flex-col gap-3 p-5">
        <div className="flex items-center justify-between gap-3">
          <div className="text-sm font-semibold text-[var(--color-text-primary)]">Email preview</div>
          <button type="button" onClick={() => setShowPreview((v) => !v)} className="btn btn-ghost btn-sm text-xs">
            {showPreview ? "Hide" : "Show"}
          </button>
        </div>
        <div className="text-xs text-[var(--color-text-secondary)]">Subject: {SAMPLE.subject}</div>
        {showPreview && (
          <pre className="m-0 whitespace-pre-wrap text-sm leading-relaxed text-[var(--color-text-primary)] font-sans">
            {SAMPLE.text}
          </pre>
        )}
        <p className="m-0 text-xs text-[var(--color-text-tertiary)]">
          The steps listed are the ones each professional is actually missing. The preview shows a sample.
        </p>
      </div>
    </div>
  );
}
