"use client";

import { useEffect, useState } from "react";
import { OfferSheet } from "@/components/referrals/OfferSheet";
import { Avatar, FooterChip, PillButton, Tick } from "@/components/referrals/ui";

export type Pro = {
  id: string;
  /** Null when the person keeps their name hidden. */
  name: string | null;
  title: string | null;
  company: string;
  photo: string | null;
  verified: boolean;
  tenure?: string | null;
  replyTime?: string | null;
  responseRate?: number | null;
};
/** The name when it is shown, otherwise the job title. */
const labelOf = (p: Pro) => p.name ?? p.title ?? "Professional";

type Details = { summary: string | null; tags: string[]; strengths: string[] };

/** Loads summary, tags and resume-based strengths for these people (12 per request). `undefined` while loading. */
function useDetails(ids: string[]): Record<string, Details | undefined> {
  const key = ids.join(",");
  const [state, setState] = useState<{ key: string; data: Record<string, Details> } | null>(null);
  useEffect(() => {
    if (ids.length === 0) return;
    let cancelled = false;
    const chunks: string[][] = [];
    for (let i = 0; i < ids.length; i += 12) chunks.push(ids.slice(i, i + 12));
    Promise.all(
      chunks.map((c) =>
        fetch("/api/referrals/professionals/details", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userIds: c }),
        })
          .then((r) => (r.ok ? r.json() : { details: {} }))
          .then((j) => (j.details ?? {}) as Record<string, Details>)
          .catch(() => ({}) as Record<string, Details>)
      )
    ).then((parts) => {
      if (!cancelled) setState({ key, data: Object.assign({}, ...parts) });
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state && state.key === key ? state.data : {};
}

type Opportunity = { id: string; title: string; location: string | null; fit: number };

/**
 * "offer": best-fitting roles at the viewer's own company for each person (verified viewers only).
 * "ask": best-fitting roles at each person's company for the viewer.
 * `undefined` while loading.
 */
function useOpportunities(ids: string[], enabled: boolean, mode: "offer" | "ask"): Record<string, Opportunity[] | undefined> {
  const key = ids.join(",");
  const [state, setState] = useState<{ key: string; data: Record<string, Opportunity[]> } | null>(null);
  useEffect(() => {
    if (!enabled || ids.length === 0) return;
    let cancelled = false;
    const chunks: string[][] = [];
    for (let i = 0; i < ids.length; i += 12) chunks.push(ids.slice(i, i + 12));
    Promise.all(
      chunks.map((c) =>
        fetch("/api/referrals/professionals/opportunities", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userIds: c, mode }),
        })
          .then((r) => (r.ok ? r.json() : { opportunities: {} }))
          .then((j) => (j.opportunities ?? {}) as Record<string, Opportunity[]>)
          .catch(() => ({}) as Record<string, Opportunity[]>)
      )
    ).then((parts) => {
      if (!cancelled) setState({ key, data: Object.assign({}, ...parts) });
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled, mode]);
  return state && state.key === key ? state.data : {};
}

function Summary({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 160;
  return (
    <div>
      <p className={`m-0 text-sm whitespace-pre-line ${open || !long ? "" : "line-clamp-3"}`}>{text}</p>
      {long && (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="min-h-[32px] cursor-pointer border-none bg-transparent p-0 text-sm font-semibold text-[var(--color-primary)]"
        >
          {open ? "Show less" : "Show more"}
        </button>
      )}
    </div>
  );
}

function RoleFits({
  heading,
  roles,
  onPick,
}: {
  heading: string;
  roles: Opportunity[] | undefined;
  onPick?: (role: Opportunity) => void;
}) {
  if (!roles || roles.length === 0) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <p className="m-0 text-xs font-semibold uppercase tracking-wide text-[var(--color-text-tertiary)]">{heading}</p>
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {roles.map((o) => (
          <li key={o.id}>
            <button
              type="button"
              onClick={() => onPick?.(o)}
              className="flex min-h-[40px] w-full cursor-pointer items-center justify-between gap-3 rounded-lg border border-[var(--color-border)] bg-transparent px-3 py-2 text-left"
            >
              <span className="min-w-0">
                <span className="block break-words text-sm font-semibold text-[var(--color-text)]">{o.title}</span>
                {o.location && <span className="block text-xs text-[var(--color-text-secondary)]">{o.location}</span>}
              </span>
              <span className="badge badge-success shrink-0">{o.fit}% fit</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ProfessionalCard({
  p,
  details,
  requestLabel,
  requestDisabled,
  onRequest,
  offerDisabled,
  onOffer,
  opportunities,
  onPickRole,
  askOpportunities,
  onPickAskRole,
}: {
  p: Pro;
  details: Details | undefined;
  opportunities?: Opportunity[] | undefined;
  onPickRole?: (role: Opportunity) => void;
  askOpportunities?: Opportunity[] | undefined;
  onPickAskRole?: (role: Opportunity) => void;
  requestLabel: string;
  requestDisabled: boolean;
  onRequest: () => void;
  offerDisabled: boolean;
  onOffer: () => void;
}) {
  return (
    <article className="card flex flex-col gap-3 p-4">
      <div className="flex items-start gap-3">
        <Avatar name={labelOf(p)} photo={p.photo} size={48} />
        <div className="min-w-0 flex-1">
          <p className="m-0 flex items-center gap-1 text-base font-semibold">
            <span className="break-words">{labelOf(p)}</span>
            {p.verified && <Tick />}
          </p>
          <p className="m-0 text-sm text-[var(--color-text-secondary)] break-words">{[p.name ? p.title : null, p.company].filter(Boolean).join(" · ")}</p>
          {p.tenure && <p className="m-0 text-xs text-[var(--color-text-tertiary)]">{p.tenure} in role</p>}
        </div>
      </div>

      {details === undefined ? (
        <div className="flex flex-col gap-1.5" aria-busy="true" aria-label="Loading profile">
          <div className="h-3 w-full animate-pulse rounded bg-[var(--color-surface-hover)]" />
          <div className="h-3 w-2/3 animate-pulse rounded bg-[var(--color-surface-hover)]" />
        </div>
      ) : (
        <>
          {details.summary && <Summary text={details.summary} />}
          {details.strengths.length > 0 && (
            <div>
              <p className="m-0 mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--color-text-tertiary)]">Strengths</p>
              <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
                {details.strengths.map((s) => (
                  <li key={s} className="flex gap-2">
                    <span aria-hidden="true" className="text-[var(--color-success)]">✓</span>
                    <span>{s}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {details.tags.length > 0 && (
            <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
              {details.tags.map((t) => (
                <li key={t} className="rounded-full border border-[var(--color-border)] px-2.5 py-0.5 text-xs text-[var(--color-text-secondary)]">{t}</li>
              ))}
            </ul>
          )}
        </>
      )}

      {p.replyTime && <FooterChip tone="muted">{p.replyTime}</FooterChip>}
      <div className="flex gap-2">
        <PillButton disabled={requestDisabled} onClick={onRequest} className="flex-1">{requestLabel}</PillButton>
        <PillButton variant="outline" disabled={offerDisabled} onClick={onOffer} className="flex-1">Offer referral</PillButton>
      </div>
      <RoleFits heading="Top fits at your company" roles={opportunities} onPick={onPickRole} />
      <RoleFits heading={`Top fits for you at ${p.company}`} roles={askOpportunities} onPick={onPickAskRole} />
    </article>
  );
}

/**
 * Professionals (by name if they show it, otherwise by title) with a summary, resume-based strengths, tags, and both actions
 * (Request referral, Offer referral). Used by the company page and by search.
 */
export function ProfessionalList({
  people,
  balance,
  creditsOn,
  canRequest,
  canOffer,
  busyId,
  onRequest,
  onNotice,
}: {
  people: Pro[];
  balance: number;
  creditsOn: boolean;
  canRequest: boolean;
  canOffer: boolean;
  busyId: string | null;
  onRequest: (id: string, extra?: { roleTitle?: string; note?: string; jobId?: string }) => Promise<unknown>;
  onNotice: (text: string) => void;
}) {
  const details = useDetails(people.map((p) => p.id));
  const opportunities = useOpportunities(people.map((p) => p.id), canOffer, "offer");
  const askOpportunities = useOpportunities(people.map((p) => p.id), canRequest, "ask");
  const [askFor, setAskFor] = useState<Pro | null>(null);
  const [askRole, setAskRole] = useState("");
  const [askJob, setAskJob] = useState<Opportunity | null>(null);
  const [askNote, setAskNote] = useState("");
  const [askSending, setAskSending] = useState(false);
  const [askError, setAskError] = useState<string | null>(null);
  const [offerFor, setOfferFor] = useState<Pro | null>(null);
  const [role, setRole] = useState("");
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    if (!offerFor) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/referrals/offers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ candidateId: offerFor.id, roleTitle: role.trim(), note }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Could not send the offer.");
      setOfferFor(null);
      onNotice("Offer sent. They can accept or decline.");
    } catch (err: unknown) {
      setError((err instanceof Error && err.message) || "Could not send the offer.");
    } finally {
      setSending(false);
    }
  };

  const sendAsk = async () => {
    if (!askFor) return;
    setAskSending(true);
    setAskError(null);
    try {
      const roleTitle = askRole.trim();
      // If they typed a different role, the tapped posting no longer applies.
      const jobId = askJob?.title.trim() === roleTitle ? askJob.id : undefined;
      const result = await onRequest(askFor.id, { roleTitle, note: askNote.trim(), jobId });
      // The hub returns null on failure and shows the reason; keep the sheet so nothing typed is lost.
      if (result === null) setAskError("Could not send the request. Please try again.");
      else setAskFor(null);
    } finally {
      setAskSending(false);
    }
  };

  return (
    <>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {people.map((p) => {
          const cannotAfford = creditsOn && balance < 1;
          return (
            <li key={p.id}>
              <ProfessionalCard
                p={p}
                details={details[p.id]}
                requestDisabled={!p.verified || !canRequest || cannotAfford || busyId === p.id}
                requestLabel={
                  busyId === p.id ? "Sending…" : !p.verified ? "Not verified yet" : !canRequest ? "Verify to request" : cannotAfford ? "Need 1 credit" : "Request referral"
                }
                onRequest={() => onRequest(p.id)}
                askOpportunities={p.verified && canRequest && !cannotAfford ? askOpportunities[p.id] : undefined}
                onPickAskRole={(job) => {
                  setAskFor(p);
                  setAskJob(job);
                  setAskRole(job.title);
                  setAskNote("");
                  setAskError(null);
                }}
                offerDisabled={!canOffer}
                opportunities={canOffer ? opportunities[p.id] : undefined}
                onPickRole={(job) => {
                  setOfferFor(p);
                  setRole(job.title);
                  setNote("");
                  setError(null);
                }}
                onOffer={() => {
                  setOfferFor(p);
                  setRole("");
                  setNote("");
                  setError(null);
                }}
              />
            </li>
          );
        })}
      </ul>
      {askFor && (
        <OfferSheet
          title="Request referral"
          subtitle={`${labelOf(askFor)} · ${askFor.company}`}
          roleInput={{ value: askRole, onChange: setAskRole, placeholder: "Role you want a referral for" }}
          note={askNote}
          onNoteChange={setAskNote}
          error={askError}
          sending={askSending}
          submitLabel="Send request"
          onCancel={() => setAskFor(null)}
          onSend={sendAsk}
        />
      )}
      {offerFor && (
        <OfferSheet
          title="Offer referral"
          subtitle={`${labelOf(offerFor)} · ${offerFor.company}`}
          roleInput={{ value: role, onChange: setRole, placeholder: "Role you are hiring for" }}
          note={note}
          onNoteChange={setNote}
          error={error}
          sending={sending}
          onCancel={() => setOfferFor(null)}
          onSend={send}
        />
      )}
    </>
  );
}
