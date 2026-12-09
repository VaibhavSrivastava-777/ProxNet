"use client";

import { Avatar, FooterChip, PillButton, Tick } from "@/components/referrals/ui";

export type ProfessionalCardData = {
  id: string;
  name: string;
  title: string | null;
  photo: string | null;
  verified: boolean;
  summary?: string | null;
  skills?: string[];
  tenure?: string | null;
  replyTime?: string | null;
  responseRate?: number | null;
};

/**
 * A named professional at a company: who they are, a short summary, what they are strong at, and both actions.
 * Strengths come from their own profile (skills, time in role, how they respond), not from a comparison.
 */
export function ProfessionalCard({
  p,
  company,
  requestLabel,
  requestDisabled,
  onRequest,
  offerDisabled,
  onOffer,
}: {
  p: ProfessionalCardData;
  company: string;
  requestLabel: string;
  requestDisabled: boolean;
  onRequest: () => void;
  offerDisabled: boolean;
  onOffer: () => void;
}) {
  const strengths = [
    ...(p.skills ?? []).slice(0, 4),
    p.tenure ? `${p.tenure} in role` : null,
    p.responseRate !== null && p.responseRate !== undefined ? `${Math.round(p.responseRate * 100)}% answered` : null,
  ].filter((x): x is string => !!x);
  return (
    <article className="card flex flex-col gap-3 p-4">
      <div className="flex items-start gap-3">
        <Avatar name={p.name} photo={p.photo} size={48} />
        <div className="min-w-0 flex-1">
          <p className="m-0 flex items-center gap-1 text-base font-semibold">
            <span className="break-words">{p.name}</span>
            {p.verified && <Tick />}
          </p>
          <p className="m-0 text-sm text-[var(--color-text-secondary)] break-words">{[p.title, company].filter(Boolean).join(" · ")}</p>
        </div>
      </div>
      {p.summary && <p className="m-0 line-clamp-3 text-sm">{p.summary}</p>}
      {strengths.length > 0 && (
        <div>
          <p className="m-0 mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--color-text-tertiary)]">Strengths</p>
          <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
            {strengths.map((s) => (
              <li key={s} className="rounded-full bg-[var(--color-lilac-subtle)] px-2.5 py-1 text-xs font-medium">{s}</li>
            ))}
          </ul>
        </div>
      )}
      {p.replyTime && <FooterChip tone="muted">{p.replyTime}</FooterChip>}
      <div className="flex gap-2">
        <PillButton disabled={requestDisabled} onClick={onRequest} className="flex-1">{requestLabel}</PillButton>
        <PillButton variant="outline" disabled={offerDisabled} onClick={onOffer} className="flex-1">Offer referral</PillButton>
      </div>
    </article>
  );
}
