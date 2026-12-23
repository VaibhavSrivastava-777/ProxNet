"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PillButton } from "@/components/referrals/ui";
import type { BroadcastState } from "@/lib/referral-broadcast";

const REQUEST_STATUS: Record<string, string> = {
  requested: "Waiting",
  accepted: "Accepted",
  referral_posted: "Referred",
  completed: "Done",
  declined: "Passed",
  expired: "No answer",
  withdrawn: "Withdrawn",
};
const shortDate = (iso: string) => new Date(iso).toLocaleDateString([], { day: "numeric", month: "short" });
const splitList = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);

/** Top of the Jobs tab: start, follow and stop an anonymous broadcast. Shows nothing while unavailable. */
export function BroadcastCard({ refreshKey, onChanged }: { refreshKey: number; onChanged: () => void }) {
  const [state, setState] = useState<BroadcastState | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/referrals/broadcast", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { state: BroadcastState | null } | null) => {
        if (!cancelled && j?.state) setState(j.state);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  const stop = async () => {
    if (!window.confirm("Stop your broadcast? Requests nobody has answered yet will be withdrawn.")) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/referrals/broadcast", { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error);
      setState(json.state);
      onChanged();
    } catch (err) {
      setMessage((err instanceof Error && err.message) || "Could not stop your broadcast. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const onStarted = useCallback(
    (next: BroadcastState) => {
      setState(next);
      setOpen(false);
      onChanged();
    },
    [onChanged]
  );

  if (!state) return null;
  const live = state.active;

  return (
    <section className="card mb-4 flex flex-col gap-3 p-4" aria-label="Anonymous broadcast">
      <div className="flex flex-wrap items-center gap-1.5">
        {live && (
          <span className="badge badge-success inline-flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-current motion-safe:animate-pulse" aria-hidden="true" />
            Live
          </span>
        )}
        <span className="badge badge-neutral">Anonymous</span>
        <span className="badge badge-neutral">Filtered by AI</span>
      </div>

      {!live ? (
        <>
          <div>
            <h2 className="m-0 text-base font-semibold">Look for a referral without giving your name</h2>
            <p className="m-0 mt-1 text-sm text-[var(--color-text-secondary)]">
              AI checks open jobs, keeps the strong fits, and asks a verified professional at each company for you. They see your skills, not who you are.
            </p>
          </div>
          {state.ready ? (
            <PillButton onClick={() => setOpen(true)}>Set up my broadcast</PillButton>
          ) : (
            <Link href="/profile?complete=referrals" className="btn btn-primary no-underline">
              Add your role and resume to start
            </Link>
          )}
        </>
      ) : (
        <>
          <div>
            <h2 className="m-0 text-base font-semibold">Your anonymous broadcast is on</h2>
            <p className="m-0 mt-1 text-sm text-[var(--color-text-secondary)]">
              {live.checkedAt
                ? `Last check: ${live.jobsChecked} open job${live.jobsChecked === 1 ? "" : "s"} compared, ${live.jobsPassed} passed the AI filter. `
                : "The first AI check hasn't finished yet. "}
              AI checks again every day. Ends {shortDate(live.endsAt)}.
            </p>
          </div>
          {live.requests.length > 0 ? (
            <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Requests sent by AI">
              {live.requests.map((r) => (
                <li key={r.id} className="flex items-start justify-between gap-3 rounded-lg bg-[var(--color-surface-secondary)] px-3 py-2">
                  <span className="min-w-0">
                    <span className="block break-words text-sm font-semibold">{r.role || "Referral"}</span>
                    <span className="block text-xs text-[var(--color-text-secondary)]">{[r.company, r.fit !== null ? `${r.fit}% fit` : null].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className="shrink-0 text-xs font-semibold text-[var(--color-text-secondary)]">{REQUEST_STATUS[r.status] ?? r.status}</span>
                </li>
              ))}
            </ul>
          ) : (
            live.checkedAt && (
              <p className="m-0 text-sm text-[var(--color-text-secondary)]">
                Nothing sent yet. AI only asks when a job is a strong fit, and new jobs arrive daily.
              </p>
            )
          )}
          {message && <p role="status" className="m-0 text-sm text-red-600 dark:text-red-400">{message}</p>}
          <button
            type="button"
            onClick={stop}
            disabled={busy}
            className="min-h-[36px] cursor-pointer self-start border-none bg-transparent p-0 text-sm font-semibold text-[var(--color-text-secondary)] underline"
          >
            {busy ? "Stopping…" : "Stop broadcast"}
          </button>
        </>
      )}

      {open && <BroadcastSheet state={state} onClose={() => setOpen(false)} onStarted={onStarted} />}
    </section>
  );
}

function BroadcastSheet({ state, onClose, onStarted }: { state: BroadcastState; onClose: () => void; onStarted: (s: BroadcastState) => void }) {
  const [roles, setRoles] = useState(state.targetRoles.join(", "));
  const [employer, setEmployer] = useState("");
  const [hidden, setHidden] = useState(state.hiddenCompanies.join(", "));
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const needsEmployer = !state.employer && !state.betweenJobs;
  const { preview } = state;

  const start = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/referrals/broadcast", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetRoles: splitList(roles), employer: employer.trim(), hiddenCompanies: splitList(hidden) }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.state) throw new Error(json.error || "Could not start your broadcast. Try again.");
      onStarted(json.state);
    } catch (err) {
      setError((err instanceof Error && err.message) || "Could not start your broadcast. Try again.");
      setSending(false);
    }
  };

  const label = "flex flex-col gap-1 text-sm font-semibold";
  return (
    <div className="fixed inset-0 z-[2010] flex items-end justify-center bg-black/40 sm:items-center sm:p-4" onClick={sending ? undefined : onClose}>
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="broadcast-title"
        onSubmit={start}
        onClick={(e) => e.stopPropagation()}
        className="card flex max-h-[calc(100dvh-1rem)] w-full max-w-md flex-col gap-4 overflow-y-auto rounded-b-none p-5 sm:rounded-b-[var(--radius-lg)]"
      >
        <div>
          <h2 id="broadcast-title" className="text-h3 m-0">Your anonymous broadcast</h2>
          <p className="m-0 mt-1 text-sm text-[var(--color-text-secondary)]">On for 14 days. Stop it whenever you like.</p>
        </div>

        <div className="rounded-xl bg-[var(--color-surface-secondary)] p-3">
          <p className="m-0 mb-1 text-xs font-semibold text-[var(--color-text-secondary)]">What professionals will see</p>
          <p className="m-0 text-sm font-semibold">{preview.title}</p>
          {preview.summary && <p className="m-0 mt-1 line-clamp-4 text-sm text-[var(--color-text-secondary)]">{preview.summary}</p>}
          {preview.skills.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {preview.skills.map((s) => (
                <span key={s} className="badge badge-neutral">{s}</span>
              ))}
            </div>
          )}
          <p className="m-0 mt-2 text-xs text-[var(--color-text-secondary)]">Not shown: your name, photo, employer, resume or contact details.</p>
        </div>

        <label className={label}>
          Roles you want
          <input className="input" value={roles} onChange={(e) => setRoles(e.target.value)} placeholder="e.g. Product Manager, Program Manager" maxLength={200} />
          <span className="text-xs font-normal text-[var(--color-text-tertiary)]">Up to 3, separated by commas. Leave empty to let AI decide from your profile.</span>
        </label>
        {needsEmployer && (
          <label className={label}>
            Where do you work now?
            <input className="input" value={employer} onChange={(e) => setEmployer(e.target.value)} required minLength={2} maxLength={80} placeholder="e.g. Infosys" />
            <span className="text-xs font-normal text-[var(--color-text-tertiary)]">Only used to make sure nobody there receives this.</span>
          </label>
        )}
        <label className={label}>
          Hide from other companies
          <input className="input" value={hidden} onChange={(e) => setHidden(e.target.value)} placeholder="Optional, e.g. a client or sister company" maxLength={400} />
          {state.employer && <span className="text-xs font-normal text-[var(--color-text-tertiary)]">{state.employer} is always left out.</span>}
        </label>

        <div className="text-sm">
          <p className="m-0 mb-1 font-semibold">How AI filters</p>
          <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-[var(--color-text-secondary)]">
            <li>Only jobs with a fit of 70% or more, then AI reads each one against your profile.</li>
            <li>One verified professional per company. At most 3 requests a day.</li>
            <li>Verified professionals can also come across this card and offer you a referral.</li>
          </ul>
        </div>

        <p className="m-0 text-sm text-[var(--color-text-secondary)]">
          By starting, you let ProxNet send these requests for you. If a professional accepts, a chat opens and they see your name.
        </p>
        {error && <p role="alert" className="m-0 text-sm text-red-600 dark:text-red-400">{error}</p>}
        <div className="sticky bottom-0 -mx-5 -mb-5 flex justify-end gap-2 bg-[var(--color-surface)] px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3">
          <button type="button" onClick={onClose} disabled={sending} className="btn btn-secondary">Cancel</button>
          <button type="submit" disabled={sending} className="btn btn-primary">{sending ? "AI is checking jobs…" : "Start broadcast"}</button>
        </div>
      </form>
    </div>
  );
}
