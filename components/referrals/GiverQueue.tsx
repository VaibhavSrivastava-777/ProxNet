"use client";

import { useEffect, useState } from "react";
import { OfferSheet } from "@/components/referrals/OfferSheet";
import { Band, FooterChip, PillButton } from "@/components/referrals/ui";

type Candidate = {
  id: string;
  headline: string;
  summary: string | null;
  skills: string[];
  fit: number | null;
  activelyLooking: boolean;
  tenure: string | null;
  noticePeriod: string | null;
};
type Opportunity = { jobId: string; title: string; location: string | null; url: string | null; candidates: Candidate[] };
type Queue = { company: string; rankingAvailable: boolean; opportunities: Opportunity[] };

const NOTICE: Record<string, string> = { immediate: "Immediate joiner", "15": "15 days notice", "30": "30 days notice", "60": "60 days notice", "90": "90 days notice" };

/**
 * Referral-bonus home for a verified professional: each open role at their company with its best
 * three candidates, and one action, "Offer referral". Candidates stay anonymous until they accept.
 */
export function GiverQueue({ onOffered }: { onOffered: (text: string) => void }) {
  const [queue, setQueue] = useState<Queue | null>(null);
  const [failed, setFailed] = useState(false);
  const [target, setTarget] = useState<{ role: Opportunity; candidate: Candidate } | null>(null);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentIds, setSentIds] = useState<Set<string>>(new Set());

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

  const send = async () => {
    if (!target) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/referrals/offers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ candidateId: target.candidate.id, roleTitle: target.role.title, note }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Could not send the offer.");
      setSentIds((s) => new Set(s).add(`${target.role.jobId}|${target.candidate.id}`));
      setTarget(null);
      onOffered("Offer sent. They can accept or decline.");
    } catch (err: unknown) {
      setError((err instanceof Error && err.message) || "Could not send the offer.");
    } finally {
      setSending(false);
    }
  };

  if (failed) return <p className="m-0 text-sm text-[var(--color-text-tertiary)]">Candidates are unavailable right now. Try again soon.</p>;
  if (!queue) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading candidates">
        {[0, 1].map((i) => (
          <div key={i} className="card h-48 animate-pulse" />
        ))}
      </div>
    );
  }

  const withPeople = queue.opportunities.filter((o) => o.candidates.length > 0);
  const total = withPeople.reduce((n, o) => n + o.candidates.length, 0);

  return (
    <section className="flex flex-col gap-4" aria-label="Candidates for your company's roles">
      <Band title={`${queue.company} roles`}>
        {total > 0
          ? `${total} strong ${total === 1 ? "candidate" : "candidates"} across ${withPeople.length} ${withPeople.length === 1 ? "role" : "roles"}. Offer a referral to earn the bonus.`
          : "We'll show the best candidates here as roles open and people join."}
      </Band>

      {withPeople.length === 0 && (
        <div className="card p-4 text-sm text-[var(--color-text-secondary)]">
          {queue.opportunities.length === 0
            ? `No open roles found for ${queue.company} in the last 30 days.`
            : "No candidate matches these roles well enough yet. Check back soon, or search below."}
        </div>
      )}

      {withPeople.map((o) => (
        <div key={o.jobId} className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between gap-3 px-1">
            <h3 className="m-0 text-base font-semibold break-words">{o.title}</h3>
            {o.location && <span className="shrink-0 text-xs text-[var(--color-text-tertiary)]">{o.location}</span>}
          </div>
          {o.candidates.map((c) => {
            const done = sentIds.has(`${o.jobId}|${c.id}`);
            const facts = [c.tenure ? `${c.tenure} in role` : null, c.noticePeriod ? NOTICE[c.noticePeriod] ?? null : null].filter(Boolean).join(" · ");
            return (
              <article key={c.id} className="card flex flex-col gap-3 p-4">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="m-0 text-base font-semibold break-words">{c.headline}</p>
                    {facts && <p className="m-0 text-sm text-[var(--color-text-secondary)]">{facts}</p>}
                  </div>
                  {c.fit !== null && (
                    <span className="shrink-0 rounded-full bg-[var(--color-success-bg)] px-2.5 py-1 text-xs font-bold text-[var(--color-success)]">{c.fit}% fit</span>
                  )}
                </div>
                {c.skills.length > 0 && (
                  <p className="m-0 text-xs text-[var(--color-text-secondary)]">{c.skills.join(" · ")}</p>
                )}
                {c.activelyLooking && <FooterChip tone="good">Actively looking</FooterChip>}
                <PillButton
                  disabled={done}
                  onClick={() => {
                    setTarget({ role: o, candidate: c });
                    setNote(`Hi, I work at ${queue.company} and think you'd be a strong fit for our ${o.title} role. Happy to refer you if you're interested.`.slice(0, 200));
                    setError(null);
                  }}
                >
                  {done ? "Offer sent" : "Offer referral"}
                </PillButton>
              </article>
            );
          })}
        </div>
      ))}

      {target && (
        <OfferSheet
          title="Offer referral"
          subtitle={`${target.candidate.headline} · ${target.role.title}`}
          note={note}
          onNoteChange={setNote}
          error={error}
          sending={sending}
          onCancel={() => setTarget(null)}
          onSend={send}
        />
      )}
    </section>
  );
}
