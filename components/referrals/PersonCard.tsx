"use client";

import { useState } from "react";
import { VerificationBadge } from "@/components/verification/VerificationBadge";

type Props = {
  name: string;
  title: string | null;
  company?: string | null;
  /** Verified company domain, shown as plain text (for example dell.com). */
  domain?: string | null;
  photo: string | null;
  verified: boolean;
  /** Short decision facts, shown as chips: tenure, reply time, response rate. Empty ones are skipped. */
  facts?: (string | null | undefined)[];
  actionLabel: string;
  actionDisabled?: boolean;
  onAction: () => void;
};

function PersonAvatar({ name, photo }: { name: string; photo: string | null }) {
  const [failed, setFailed] = useState(false);
  if (photo && !failed) {
    // eslint-disable-next-line @next/next/no-img-element
    return (
      <img
        src={photo}
        alt=""
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="h-12 w-12 shrink-0 rounded-full object-cover ring-2 ring-[var(--color-lilac-subtle)]"
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[var(--color-lilac-subtle)] text-lg font-bold text-[var(--color-primary)]"
    >
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}

/**
 * One professional, laid out so the decision can be made without opening anything:
 * who they are, where they work (name and domain, as text), what to expect, and one clear action.
 */
export function PersonCard({ name, title, company, domain, photo, verified, facts, actionLabel, actionDisabled, onAction }: Props) {
  const chips = (facts ?? []).filter((f): f is string => !!f);
  return (
    <article className="card flex flex-col gap-3 p-4">
      <div className="flex items-start gap-3">
        <PersonAvatar name={name} photo={photo} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="m-0 text-base font-semibold break-words">{name}</h3>
            {verified && <VerificationBadge verified />}
          </div>
          <p className="m-0 text-sm break-words">{title || "Professional"}</p>
          {(company || domain) && (
            <p className="m-0 text-xs text-[var(--color-text-secondary)] break-words">
              {company}
              {company && domain ? " · " : ""}
              {domain && <span className="text-[var(--color-text-tertiary)]">{domain}</span>}
            </p>
          )}
        </div>
      </div>
      {chips.length > 0 && (
        <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
          {chips.map((c) => (
            <li key={c} className="rounded-full bg-[var(--color-lilac-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--color-text)]">
              {c}
            </li>
          ))}
        </ul>
      )}
      <button type="button" disabled={actionDisabled} onClick={onAction} className="btn btn-primary w-full">
        {actionLabel}
      </button>
    </article>
  );
}
