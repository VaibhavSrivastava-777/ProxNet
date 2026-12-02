"use client";

import { useEffect, useMemo, useState } from "react";

export type SearchCompany = { key: string; name: string; count: number; logoUrl: string | null };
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
  balance: number;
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
    <svg
      role="img"
      aria-label="Verified"
      viewBox="0 0 20 20"
      width="16"
      height="16"
      className="shrink-0"
    >
      <circle cx="10" cy="10" r="10" fill="#16a34a" />
      <path d="M6 10.5l2.5 2.5L14 7.5" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Search box for companies (by name) and professionals (by designation). Filters in memory. */
export function ReferralSearch({ query, onQueryChange, balance, canRequest, busyId, onRequest, onOpenCompany }: Props) {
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
      .slice(0, MAX_COMPANIES);
    const people = index.people
      .filter((p) => (p.title ?? "").toLowerCase().includes(term))
      .slice(0, MAX_PEOPLE);
    return { companies, people };
  }, [index, term, active]);

  const loading = !index && !loadError;

  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <input
          type="search"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Search companies or designations, e.g. Dell, Product Manager"
          className="input w-full"
          aria-label="Search companies or designations"
        />
      </div>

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
              <ul className="flex flex-col gap-2 list-none p-0 m-0">
                {results.companies.map((c) => (
                  <li key={c.key}>
                    <button
                      type="button"
                      onClick={() => onOpenCompany(c)}
                      className="card flex w-full items-center justify-between p-3 text-left cursor-pointer"
                    >
                      <span className="font-semibold">{c.name}</span>
                      <span className="text-xs text-[var(--color-text-secondary)]">
                        {c.count} {c.count === 1 ? "professional" : "professionals"}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {results.people.length > 0 && (
            <div className="flex flex-col gap-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">Professionals</div>
              <ul className="flex flex-col gap-2 list-none p-0 m-0">
                {results.people.map((p) => {
                  const cannotAfford = balance < 1;
                  const disabled = !canRequest || !p.verified || cannotAfford || busyId === p.id;
                  return (
                    <li key={p.id} className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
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
                        className="btn btn-primary btn-sm w-full sm:w-auto shrink-0"
                      >
                        {busyId === p.id
                          ? "Sending…"
                          : !p.verified
                            ? "Not verified yet"
                            : cannotAfford
                              ? "Need 1 credit"
                              : "Request referral"}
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
