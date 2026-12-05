"use client";

import { useCallback, useEffect, useState } from "react";

type Overview = {
  professionals: { total: number; openToReferrals: number; verifiedGivers: number; summaries: number; rankable: number };
  readiness: {
    incomplete: number;
    gapCounts: { role: number; company: number; summary: number; resume: number };
    reminderEligible: number;
    remindedLast7: number;
  };
  requests30d: { total: number; byStatus: Record<string, number> };
  capped: boolean;
};

function pct(part: number, whole: number): string {
  if (!whole) return "0%";
  return `${Math.round((part / whole) * 100)}%`;
}

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="bg-[var(--color-surface-hover)]/40 p-3 rounded-xl">
      <div className="text-[11px] font-bold text-[var(--color-text-tertiary)] uppercase tracking-wider">{label}</div>
      <div className="text-xl font-extrabold text-[var(--color-text-primary)] mt-1">{value}</div>
      {hint && <div className="text-xs text-[var(--color-text-secondary)] mt-0.5">{hint}</div>}
    </div>
  );
}

function Indicator({ title, value, detail, tone }: { title: string; value: string; detail: string; tone: "good" | "warn" | "neutral" }) {
  const toneClass =
    tone === "good"
      ? "bg-emerald-500/10 text-emerald-600"
      : tone === "warn"
        ? "bg-amber-500/10 text-amber-600"
        : "bg-blue-500/10 text-blue-600";
  return (
    <div className="card flex flex-col gap-2 p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="text-sm font-semibold text-[var(--color-text-primary)]">{title}</div>
        <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${toneClass}`}>{value}</span>
      </div>
      <p className="m-0 text-xs text-[var(--color-text-secondary)]">{detail}</p>
    </div>
  );
}

const STATUS_LABEL: Record<string, string> = {
  requested: "Requested",
  offered: "Offered",
  accepted: "Accepted",
  referral_posted: "Referral posted",
  completed: "Completed",
  declined: "Declined",
  expired: "Expired",
  withdrawn: "Withdrawn",
};

/** Referral overview: the admin landing page. Everything here is about the referral marketplace. */
export function ReferralOverview({ onNavigateTab }: { onNavigateTab: (tab: "reminders") => void }) {
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/referral-overview", { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Could not load the overview.");
      setData(json as Overview);
    } catch (err: unknown) {
      setError((err instanceof Error && err.message) || "Could not load the overview.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/referral-overview", { cache: "no-store" })
      .then((res) => res.json().then((json) => ({ ok: res.ok, json })))
      .then(({ ok, json }) => {
        if (cancelled) return;
        if (!ok) throw new Error(json.error || "Could not load the overview.");
        setData(json as Overview);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError((err instanceof Error && err.message) || "Could not load the overview.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!data) {
    return (
      <div className="card p-5 text-sm text-[var(--color-text-secondary)]">
        {loading ? "Loading referral overview…" : error || "No data."}
      </div>
    );
  }

  const p = data.professionals;
  const r = data.readiness;
  const req = data.requests30d;
  const byStatus = req.byStatus;
  const inFlight = (byStatus.offered ?? 0) + (byStatus.requested ?? 0) + (byStatus.accepted ?? 0) + (byStatus.referral_posted ?? 0);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[var(--color-text-primary)] m-0">Referral overview</h2>
          <p className="text-xs text-[var(--color-text-secondary)] mt-1 m-0">
            Who is ready to give or get referrals, and how requests are moving.
          </p>
        </div>
        <button onClick={load} disabled={loading} className="btn btn-secondary btn-sm text-xs">
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>
      {error && <p className="m-0 text-sm text-red-600 dark:text-red-400">{error}</p>}
      {data.capped && (
        <p className="m-0 text-xs text-amber-600">Counts are capped at the first 10,000 profiles.</p>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Stat label="Professionals" value={p.total} hint="Active accounts" />
        <Stat label="Open to referrals" value={p.openToReferrals} hint={pct(p.openToReferrals, p.total)} />
        <Stat label="Verified givers" value={p.verifiedGivers} hint={`${pct(p.verifiedGivers, p.total)} verified work email`} />
        <Stat label="Summaries written" value={p.summaries} hint={`${pct(p.summaries, p.total)} of profiles`} />
        <Stat label="Ranked for referrals" value={p.rankable} hint="Have a ranking embedding" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Indicator
          title="Referral readiness"
          value={r.incomplete === 0 ? "All ready" : `${r.incomplete} not ready`}
          tone={r.incomplete === 0 ? "good" : "warn"}
          detail={`Missing: ${r.gapCounts.role} role, ${r.gapCounts.company} verified email, ${r.gapCounts.summary} summary, ${r.gapCounts.resume} resume. Profiles without a summary are not ranked.`}
        />
        <div className="card flex flex-col gap-2 p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="text-sm font-semibold text-[var(--color-text-primary)]">Profile reminders</div>
            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-600">
              {r.reminderEligible} eligible
            </span>
          </div>
          <p className="m-0 text-xs text-[var(--color-text-secondary)]">
            Emails professionals whose profiles are not ready for referrals. Each person gets at most one every 7 days.
            {" "}{r.remindedLast7} reminded in the last 7 days.
          </p>
          <div>
            <button type="button" onClick={() => onNavigateTab("reminders")} className="btn btn-primary btn-sm text-xs">
              Open reminders
            </button>
          </div>
        </div>
      </div>

      <div className="card flex flex-col gap-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="text-sm font-semibold text-[var(--color-text-primary)]">Referral requests, last 30 days</div>
          <span className="text-xs text-[var(--color-text-secondary)]">
            {req.total} total · {inFlight} in progress
          </span>
        </div>
        {req.total === 0 ? (
          <p className="m-0 text-sm text-[var(--color-text-tertiary)]">No referral requests or offers in the last 30 days.</p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {Object.entries(STATUS_LABEL).map(([key, label]) => (
              <div key={key} className="flex items-center justify-between rounded-lg bg-[var(--color-surface-hover)]/40 px-3 py-2">
                <span className="text-xs text-[var(--color-text-secondary)]">{label}</span>
                <span className="text-sm font-bold text-[var(--color-text-primary)]">{byStatus[key] ?? 0}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
