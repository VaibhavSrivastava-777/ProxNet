"use client";

import { useEffect, useState } from "react";
import { VerificationBadge } from "@/components/verification/VerificationBadge";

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

type Props = {
  query: string;
  onQueryChange: (q: string) => void;
  balance: number;
  canRequest: boolean;
  busyId: string | null;
  onRequest: (giverId: string) => Promise<unknown>;
  onOpenCompany: (company: SearchCompany) => void;
};

/** Search box for companies (by name) and professionals (by designation). */
export function ReferralSearch({ query, onQueryChange, balance, canRequest, busyId, onRequest, onOpenCompany }: Props) {
  const [companies, setCompanies] = useState<SearchCompany[]>([]);
  const [people, setPeople] = useState<SearchPerson[]>([]);
  const [loading, setLoading] = useState(false);
  const term = query.trim();
  const active = term.length >= 2;

  // Debounced search.
  useEffect(() => {
    if (!active) {
      setCompanies([]);
      setPeople([]);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true);
      fetch(`/api/referrals/search?q=${encodeURIComponent(term)}`, { cache: "no-store", signal: controller.signal })
        .then((r) => r.json())
        .then((j) => {
          setCompanies(j.companies ?? []);
          setPeople(j.people ?? []);
        })
        .catch(() => {})
        .finally(() => setLoading(false));
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [term, active]);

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
          {loading && <p className="m-0 text-sm text-[var(--color-text-secondary)]">Searching…</p>}

          {!loading && companies.length === 0 && people.length === 0 && (
            <p className="m-0 text-sm text-[var(--color-text-secondary)]">No matches for “{term}”.</p>
          )}

          {companies.length > 0 && (
            <div className="flex flex-col gap-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">Companies</div>
              <ul className="flex flex-col gap-2 list-none p-0 m-0">
                {companies.map((c) => (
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

          {people.length > 0 && (
            <div className="flex flex-col gap-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">Professionals</div>
              <ul className="flex flex-col gap-2 list-none p-0 m-0">
                {people.map((p) => {
                  const cannotAfford = balance < 1;
                  const disabled = !canRequest || !p.verified || cannotAfford || busyId === p.id;
                  return (
                    <li key={p.id} className="card flex items-center justify-between gap-3 p-4">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-semibold truncate">{p.name}</span>
                          <VerificationBadge verified={p.verified} />
                        </div>
                        <div className="text-xs text-[var(--color-text-secondary)] truncate">
                          {p.title || "Professional"} · {p.company}
                        </div>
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
