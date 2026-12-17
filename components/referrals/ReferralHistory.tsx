"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { nextAction, type ReferralStatus } from "@/lib/referral-next-actions";
import { Chip } from "@/components/referrals/ui";

type Person = { full_name: string | null; job_title: string | null } | null;
type Row = {
  id: string;
  company: string;
  status: ReferralStatus;
  direction?: "seeker_initiated" | "giver_initiated";
  role_title?: string | null;
  created_at: string;
  completed_at?: string | null;
  thread_id: string | null;
  seeker: Person;
  giver: Person;
};
type Item = Row & { viewer: "giver" | "seeker"; when: string };

const FINISHED: ReferralStatus[] = ["completed", "declined", "expired", "withdrawn"];
type Filter = "all" | ReferralStatus;

const STATUS_LABEL: Partial<Record<ReferralStatus, string>> = {
  completed: "Completed",
  declined: "Declined",
  expired: "Expired. No response in time.",
  withdrawn: "Withdrawn",
};

const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "completed", label: "Completed" },
  { key: "expired", label: "Expired" },
  { key: "declined", label: "Declined" },
  { key: "withdrawn", label: "Withdrawn" },
];

const dateText = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

/** Referrals that are finished (completed, declined, expired, withdrawn), with the next best step where one exists. */
export function ReferralHistory() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/referrals", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j: { asGiver: Row[]; asSeeker: Row[] }) => {
        if (cancelled) return;
        const tag = (rows: Row[], viewer: "giver" | "seeker"): Item[] =>
          rows
            .filter((r) => FINISHED.includes(r.status))
            .map((r) => ({ ...r, viewer, when: r.completed_at || r.created_at }));
        const all = [...tag(j.asGiver ?? [], "giver"), ...tag(j.asSeeker ?? [], "seeker")];
        all.sort((a, b) => b.when.localeCompare(a.when));
        setItems(all);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, []);

  const shown = (items ?? []).filter((i) => filter === "all" || i.status === filter);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-h2 m-0">Referral history</h1>
        <Link href="/referrals?tab=activity" className="text-sm font-semibold text-[var(--color-primary)]">
          Active referrals
        </Link>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filter history">
        {FILTERS.map((f) => (
          <Chip key={f.key} active={filter === f.key} onClick={() => setFilter(f.key)}>
            {f.label}
          </Chip>
        ))}
      </div>

      {failed && <p className="m-0 text-sm text-[var(--color-text-secondary)]">History is unavailable right now. Try again soon.</p>}
      {!failed && items === null && (
        <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading history">
          {[0, 1, 2].map((i) => (
            <div key={i} className="card h-24 animate-pulse" />
          ))}
        </div>
      )}
      {items !== null && shown.length === 0 && (
        <p className="m-0 text-sm text-[var(--color-text-secondary)]">
          {items.length === 0 ? "Finished referrals will show up here." : "Nothing here for this filter."}
        </p>
      )}

      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {shown.map((i) => {
          const other = i.viewer === "giver" ? i.seeker : i.giver;
          const who =
            i.viewer === "giver"
              ? other?.full_name || "Anonymous candidate"
              : other?.full_name || "A verified professional";
          const action = nextAction({ viewer: i.viewer, status: i.status, direction: i.direction });
          return (
            <li key={`${i.viewer}-${i.id}`} className="card flex flex-col gap-2 p-3 sm:p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-semibold break-words">{i.role_title || "Referral"}</div>
                  <div className="text-xs text-[var(--color-text-secondary)] break-words">
                    {who} · {i.company}
                  </div>
                  <div className="text-xs text-[var(--color-text-tertiary)]">
                    {i.viewer === "giver" ? "As referrer" : "As candidate"} · {dateText(i.when)}
                  </div>
                </div>
                <span
                  className={`shrink-0 text-xs font-semibold ${
                    i.status === "completed" ? "text-[var(--color-success)]" : "text-[var(--color-text-secondary)]"
                  }`}
                >
                  {STATUS_LABEL[i.status]}
                </span>
              </div>
              {(i.thread_id || action) && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {i.thread_id ? (
                    <Link href={`/jobs/chat/${i.thread_id}`} className="text-sm font-semibold text-[var(--color-primary)]">
                      Open chat
                    </Link>
                  ) : (
                    <span />
                  )}
                  {action?.kind === "find" && (
                    <Link
                      href={`/referrals?tab=${i.viewer === "giver" ? "refer" : "jobs"}`}
                      className="btn btn-secondary btn-sm"
                    >
                      {action.label}
                    </Link>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
