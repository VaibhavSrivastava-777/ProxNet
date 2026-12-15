"use client";

import { useEffect, useState } from "react";
import { NotesBlock, useFitNotes } from "@/components/referrals/FitNotes";
import { OfferSheet } from "@/components/referrals/OfferSheet";
import { Band, CompanyTile, FooterChip, PillButton } from "@/components/referrals/ui";

type Opportunity = {
  jobId: string;
  title: string;
  location: string | null;
  url: string | null;
  matchCount: number;
  bestFit: number | null;
};
type Queue = { company: string; rankingAvailable: boolean; opportunities: Opportunity[] };
type Candidate = {
  id: string;
  headline: string;
  summary: string | null;
  skills: string[];
  fit: number | null;
  identity: { name: string | null; company: string | null } | null;
  signals: { tenure: string | null; noticePeriod: string | null; activelyLooking: boolean };
};

const NOTICE: Record<string, string> = { immediate: "Immediate joiner", "15": "15 days notice", "30": "30 days notice", "60": "60 days notice", "90": "90 days notice" };

/**
 * Referral-bonus home for a verified professional: each open role at their company, with how many
 * candidates match. Opening a role lists every match at or above the minimum fit, with strengths and gaps.
 */
export function GiverQueue({ onOffered, refreshKey = 0 }: { onOffered: (text: string) => void; refreshKey?: number }) {
  const [queue, setQueue] = useState<Queue | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<Opportunity | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/referrals/queue", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j: Queue) => !cancelled && setQueue(j))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, []);

  // Background refresh when the tab is reopened: the current list stays until new data lands.
  useEffect(() => {
    if (refreshKey === 0) return;
    let cancelled = false;
    fetch("/api/referrals/queue", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j: Queue) => !cancelled && setQueue(j))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  if (failed) return <p className="m-0 text-sm text-[var(--color-text-tertiary)]">Candidates are unavailable right now. Try again soon.</p>;
  if (!queue) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading roles">
        {[0, 1].map((i) => (
          <div key={i} className="card h-28 animate-pulse" />
        ))}
      </div>
    );
  }

  const withPeople = queue.opportunities.filter((o) => o.matchCount > 0);
  const total = withPeople.reduce((n, o) => n + o.matchCount, 0);

  return (
    <section className="flex flex-col gap-3" aria-label="Candidates for your company's roles">
      <Band title={`${queue.company} roles`}>
        {total > 0
          ? `${total} ${total === 1 ? "match" : "matches"} across ${withPeople.length} ${withPeople.length === 1 ? "role" : "roles"}. Offer a referral to earn the bonus.`
          : "We'll show matching candidates here as roles open and people join."}
      </Band>

      {withPeople.length === 0 && (
        <div className="card p-4 text-sm text-[var(--color-text-secondary)]">
          {queue.opportunities.length === 0
            ? `No open roles found for ${queue.company} in the last 30 days.`
            : "No candidate matches these roles well enough yet. Check back soon."}
        </div>
      )}

      {withPeople.map((o) => (
        <button
          key={o.jobId}
          type="button"
          onClick={() => setOpen(o)}
          className="card flex w-full cursor-pointer items-center gap-3 p-4 text-left"
        >
          <CompanyTile name={queue.company} />
          <span className="min-w-0 flex-1">
            <span className="block break-words text-base font-semibold">{o.title}</span>
            <span className="block text-sm text-[var(--color-text-secondary)]">
              {[queue.company, o.location].filter(Boolean).join(" · ")}
            </span>
          </span>
          <span className="flex shrink-0 flex-col items-end gap-1">
            <span className="rounded-full bg-[var(--color-success-bg)] px-2.5 py-1 text-xs font-bold text-[var(--color-success)]">
              {o.matchCount} {o.matchCount === 1 ? "match" : "matches"}
            </span>
            {o.bestFit !== null && <span className="text-xs text-[var(--color-text-tertiary)]">best {o.bestFit}%</span>}
          </span>
        </button>
      ))}

      {open && <MatchesModal company={queue.company} role={open} onClose={() => setOpen(null)} onOffered={onOffered} />}
    </section>
  );
}

/** Every candidate at or above the minimum fit for one role, with why they fit. */
function MatchesModal({
  company,
  role,
  onClose,
  onOffered,
}: {
  company: string;
  role: Opportunity;
  onClose: () => void;
  onOffered: (text: string) => void;
}) {
  const [candidates, setCandidates] = useState<Candidate[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [target, setTarget] = useState<Candidate | null>(null);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<Set<string>>(new Set());

  useEffect(() => {
    let cancelled = false;
    fetch("/api/referrals/candidates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: role.title, jobId: role.jobId }),
    })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => !cancelled && setCandidates(j.candidates ?? []))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [role]);

  const ids = candidates ? candidates.map((c) => c.id) : undefined;
  const notes = useFitNotes(candidates ? role.jobId : null, ids);

  const send = async () => {
    if (!target) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/referrals/offers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ candidateId: target.id, roleTitle: role.title, note }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        // Already offered (by you or a colleague): take them off the list instead of leaving a dead button.
        if (res.status === 409) {
          setCandidates((list) => (list ?? []).filter((c) => c.id !== target.id));
          setTarget(null);
          onOffered(json.error || "This candidate was already offered this role.");
          return;
        }
        throw new Error(json.error || "Could not send the offer.");
      }
      setCandidates((list) => (list ?? []).filter((c) => c.id !== target.id));
      setSent((s) => new Set(s).add(target.id));
      setTarget(null);
      onOffered("Offer sent. They can accept or decline.");
    } catch (err: unknown) {
      setError((err instanceof Error && err.message) || "Could not send the offer.");
    } finally {
      setSending(false);
    }
  };

  return (
    <>
    <div className="fixed inset-0 z-[2000] flex items-end justify-center bg-black/50 sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Matches for ${role.title}`}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[calc(100dvh-0.5rem)] w-full max-w-lg flex-col rounded-t-3xl bg-[var(--color-bg)] sm:rounded-3xl"
      >
        <div className="flex items-start justify-between gap-3 p-5 pb-3">
          <div className="min-w-0">
            <h2 className="text-h3 m-0 break-words">{role.title}</h2>
            <p className="m-0 text-sm text-[var(--color-text-secondary)]">
              {[company, role.location].filter(Boolean).join(" · ")}
              {candidates ? ` · ${candidates.length} ${candidates.length === 1 ? "match" : "matches"}` : ""}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="min-h-[44px] min-w-[44px] cursor-pointer border-none bg-transparent text-2xl text-[var(--color-text-secondary)]">
            ×
          </button>
        </div>

        <div className="flex flex-col gap-3 overflow-y-auto overscroll-contain px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          {failed && <p className="m-0 text-sm text-[var(--color-text-tertiary)]">Could not load matches. Try again.</p>}
          {!candidates && !failed && [0, 1, 2].map((i) => <div key={i} className="card h-36 animate-pulse" />)}
          {candidates?.length === 0 && <p className="m-0 text-sm text-[var(--color-text-secondary)]">No candidate reaches the minimum fit yet.</p>}
          {candidates?.map((c) => {
            const done = sent.has(c.id);
            const facts = [c.signals.tenure ? `${c.signals.tenure} in role` : null, c.signals.noticePeriod ? NOTICE[c.signals.noticePeriod] ?? null : null]
              .filter(Boolean)
              .join(" · ");
            const who = c.identity?.name || null;
            return (
              <article key={c.id} className="card flex flex-col gap-3 p-4">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="m-0 text-base font-semibold break-words">{who ?? c.headline}</p>
                    <p className="m-0 text-sm text-[var(--color-text-secondary)] break-words">
                      {who ? [c.headline, c.identity?.company].filter(Boolean).join(" · ") : facts || "Name shown after they accept"}
                    </p>
                    {who && facts && <p className="m-0 text-xs text-[var(--color-text-tertiary)]">{facts}</p>}
                  </div>
                  {c.fit !== null && (
                    <span className="shrink-0 rounded-full bg-[var(--color-success-bg)] px-2.5 py-1 text-xs font-bold text-[var(--color-success)]">{c.fit}%</span>
                  )}
                </div>
                <NotesBlock notes={notes[c.id]} />
                {notes[c.id] === null && c.skills.length > 0 && (
                  <p className="m-0 text-xs text-[var(--color-text-secondary)]">{c.skills.join(" · ")}</p>
                )}
                {c.signals.activelyLooking && <FooterChip tone="good">Actively looking</FooterChip>}
                <PillButton
                  disabled={done}
                  onClick={() => {
                    setTarget(c);
                    setNote(`Hi, I work at ${company} and think you'd be a strong fit for our ${role.title} role. Happy to refer you if you're interested.`.slice(0, 200));
                    setError(null);
                  }}
                >
                  {done ? "Offer sent" : "Offer referral"}
                </PillButton>
              </article>
            );
          })}
        </div>
      </div>
    </div>
    {target && (
      <OfferSheet
        title="Offer referral"
        subtitle={`${target.identity?.name ?? target.headline} · ${role.title}`}
        note={note}
        onNoteChange={setNote}
        error={error}
        sending={sending}
        onCancel={() => setTarget(null)}
        onSend={send}
      />
    )}
    </>
  );
}
