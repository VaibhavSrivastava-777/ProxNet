"use client";

import { useEffect, useMemo, useState } from "react";

export type SearchCompany = { key: string; name: string; count: number; verifiedCount: number; logoUrl: string | null };
type SearchPerson = {
  id: string;
  name: string;
  title: string | null;
  company: string;
  companyKey: string;
  photo: string | null;
  verified: boolean;
};
type SearchIndex = { companies: SearchCompany[]; people: SearchPerson[] };

type Props = {
  query: string;
  onQueryChange: (q: string) => void;
  verifiedOnly: boolean;
  balance: number;
  creditsOn: boolean;
  canRequest: boolean;
  busyId: string | null;
  onRequest: (giverId: string) => Promise<unknown>;
  onOpenCompany: (company: SearchCompany) => void;
};

const MAX_COMPANIES = 10;
const MAX_PEOPLE = 30;

// Loaded once per page session and shared across mounts, so tab switches and typing never refetch.
let indexPromise: Promise<SearchIndex> | null = null;

function loadIndex(): Promise<SearchIndex> {
  if (!indexPromise) {
    indexPromise = fetch("/api/referrals/directory", { cache: "no-store" })
      .then((r) => {
        if (!r.ok) throw new Error("Failed to load search index");
        return r.json() as Promise<SearchIndex>;
      })
      .catch((err) => {
        indexPromise = null; // allow a retry on next mount
        throw err;
      });
  }
  return indexPromise;
}

function VerifiedTick() {
  return (
    <svg role="img" aria-label="Verified" viewBox="0 0 20 20" width="16" height="16" className="shrink-0">
      <circle cx="10" cy="10" r="10" fill="#16a34a" />
      <path d="M6 10.5l2.5 2.5L14 7.5" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Search box for companies (by name) and professionals (by designation). Filters in memory. */
export function ReferralSearch({
  query,
  onQueryChange,
  verifiedOnly,
  balance,
  creditsOn,
  canRequest,
  busyId,
  onRequest,
  onOpenCompany,
}: Props) {
  const [index, setIndex] = useState<SearchIndex | null>(null);
  const [loadError, setLoadError] = useState(false);
  const term = query.trim().toLowerCase();
  const active = term.length >= 2;

  useEffect(() => {
    let cancelled = false;
    loadIndex()
      .then((data) => {
        if (!cancelled) setIndex(data);
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const results = useMemo(() => {
    if (!index || !active) return { companies: [] as SearchCompany[], people: [] as SearchPerson[] };
    const companies = index.companies
      .filter((c) => c.name.toLowerCase().includes(term))
      .filter((c) => !verifiedOnly || c.verifiedCount > 0)
      .slice(0, MAX_COMPANIES);
    const people = index.people
      .filter((p) => (p.title ?? "").toLowerCase().includes(term))
      .filter((p) => !verifiedOnly || p.verified)
      .slice(0, MAX_PEOPLE);
    return { companies, people };
  }, [index, term, active, verifiedOnly]);

  const loading = !index && !loadError;

  return (
    <div className="flex flex-col gap-3">
      <input
        type="search"
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
        placeholder="Search companies or designations"
        className="input w-full min-h-11 sm:min-h-0"
        aria-label="Search companies or designations"
      />

      {active && (
        <div className="flex flex-col gap-4">
          {loading && <p className="m-0 text-sm text-[var(--color-text-secondary)]">Loading search…</p>}

          {loadError && (
            <p className="m-0 text-sm text-[var(--color-text-secondary)]">Search is unavailable right now. Please refresh.</p>
          )}

          {!loading && !loadError && results.companies.length === 0 && results.people.length === 0 && (
            <p className="m-0 text-sm text-[var(--color-text-secondary)]">No matches for “{query.trim()}”.</p>
          )}

          {results.companies.length > 0 && (
            <div className="flex flex-col gap-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">Companies</div>
              <ul className="flex flex-col list-none p-0 m-0 overflow-hidden rounded-[var(--radius-lg)] bg-[var(--color-surface)] shadow-[var(--shadow-card)] divide-y divide-[var(--color-border-light)]">
                {results.companies.map((c) => {
                  const shown = verifiedOnly ? c.verifiedCount : c.count;
                  return (
                    <li key={c.key}>
                      <button
                        type="button"
                        onClick={() => onOpenCompany(c)}
                        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left cursor-pointer bg-transparent border-none active:bg-[var(--color-surface-hover)]"
                      >
                        <span className="font-semibold break-words min-w-0">{c.name}</span>
                        <span className="shrink-0 text-xs text-[var(--color-text-secondary)]">
                          {shown} {shown === 1 ? (verifiedOnly ? "verified" : "professional") : verifiedOnly ? "verified" : "professionals"}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {results.people.length > 0 && (
            <div className="flex flex-col gap-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">Professionals</div>
              <ul className="flex flex-col list-none p-0 m-0 overflow-hidden rounded-[var(--radius-lg)] bg-[var(--color-surface)] shadow-[var(--shadow-card)] divide-y divide-[var(--color-border-light)]">
                {results.people.map((p) => {
                  const cannotAfford = creditsOn && balance < 1;
                  const disabled = !canRequest || !p.verified || cannotAfford || busyId === p.id;
                  return (
                    <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold break-words">{p.name}</span>
                          {p.verified && <VerifiedTick />}
                        </div>
                        <div className="text-sm text-[var(--color-text)] break-words">{p.title || "Professional"}</div>
                        <div className="text-xs text-[var(--color-text-secondary)] break-words">{p.company}</div>
                      </div>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => onRequest(p.id)}
                        className="btn btn-primary btn-sm shrink-0"
                      >
                        {busyId === p.id
                          ? "Sending…"
                          : !p.verified
                            ? "Not verified"
                            : cannotAfford
                              ? "Need 1 credit"
                              : "Request"}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
