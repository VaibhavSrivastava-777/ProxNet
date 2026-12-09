"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CompanyLogo } from "@/components/referrals/CompanyLogo";
import { RequestSheet } from "@/components/referrals/RequestSheet";

type Match = {
  jobId: string | null;
  title: string;
  company: string;
  location: string | null;
  url: string | null;
  postedAt: string | null;
  fit: number | null;
  insiderCount: number;
  replyTime: string | null;
  logoUrl: string | null;
  joiningSoon: number;
  interested: boolean;
};
type InProgress = { company: string; status: string; requestId: string };
type Feed = { hasResume: boolean; rankingAvailable: boolean; matches: Match[]; inProgress: InProgress[] };

const STATUS_TEXT: Record<string, string> = {
  requested: "Request sent, waiting for a reply",
  accepted: "Accepted, next steps in Activity",
  referral_posted: "Submitted",
};

function postedLabel(iso: string | null): string | null {
  if (!iso) return null;
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (days <= 0) return "posted today";
  return `posted ${days} day${days === 1 ? "" : "s"} ago`;
}

function fitClass(fit: number): string {
  if (fit >= 80) return "badge-success";
  if (fit >= 60) return "badge-warning";
  return "badge-neutral";
}

const matchKey = (m: Match) => `${m.company.toLowerCase()}|${m.title.toLowerCase()}`;

/**
 * Matches (UX review section 5): roles with verified insiders, ranked by resume fit.
 * In-progress companies sit in a strip at the top and are left out of the list.
 * "Add a job" runs the same analysis as Check job fit and adds a match card at the top.
 */
export function MatchesFeed({ onSent }: { onSent: (text: string) => void }) {
  const [feed, setFeed] = useState<Feed | null>(null);
  const [failed, setFailed] = useState(false);
  const [asking, setAsking] = useState<Match | null>(null);
  const [added, setAdded] = useState<Match[]>([]);
  const [notified, setNotified] = useState<Set<string>>(new Set());
  const [jobUrl, setJobUrl] = useState("");
  const [jobText, setJobText] = useState("");
  const [needsText, setNeedsText] = useState(false);
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/referrals/matches", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j: Feed) => {
        if (!cancelled) setFeed(j);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const addJob = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdding(true);
    setAddError(null);
    const res = await fetch("/api/referrals/matches/add-job", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: jobUrl.trim(), text: jobText.trim() }),
    });
    const json = await res.json().catch(() => ({}));
    setAdding(false);
    if (!res.ok) {
      // Unreadable link: ask for the description instead of failing silently.
      if (json.code === "no_job_text") setNeedsText(true);
      return setAddError(json.error || "Could not check that job.");
    }
    setAdded((list) => [json.match as Match, ...list]);
    setJobUrl("");
    setJobText("");
    setNeedsText(false);
  };

  const notifyMe = async (m: Match) => {
    const res = await fetch("/api/referrals/interest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ company: m.company, on: true }),
    });
    if (res.ok) setNotified((s) => new Set(s).add(matchKey(m)));
  };

  if (failed) return <p className="m-0 text-sm text-[var(--color-text-tertiary)]">Matches are unavailable right now. Try again soon.</p>;
  if (!feed) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading matches">
        {[0, 1].map((i) => (
          <div key={i} className="card h-28 animate-pulse p-4" />
        ))}
      </div>
    );
  }

  const cards = [...added, ...feed.matches];

  return (
    <section className="flex flex-col gap-3" aria-label="Matches">
      <div>
        <h2 className="text-h3 m-0">Matches</h2>
        <p className="text-caption m-0 mt-1">
          {feed.hasResume && feed.rankingAvailable
            ? "Roles where a verified professional can refer you, ranked by how well your resume fits."
            : "Roles where a verified professional can refer you. Add your resume to see how well you fit each one."}
        </p>
      </div>

      <form onSubmit={addJob} className="card flex flex-col gap-2 p-4" aria-label="Add a job">
        <label htmlFor="add-job-url" className="text-sm font-semibold">Add a job</label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id="add-job-url"
            type="url"
            value={jobUrl}
            onChange={(e) => setJobUrl(e.target.value)}
            placeholder="Paste a job link"
            className="input flex-1"
          />
          <button type="submit" disabled={adding || !jobUrl.trim()} className="btn btn-primary btn-sm">
            {adding ? "Checking…" : "Check job"}
          </button>
        </div>
        {needsText && (
          <textarea
            value={jobText}
            onChange={(e) => setJobText(e.target.value)}
            placeholder="We couldn't read that link. Paste the job description here (at least a few sentences)."
            className="input min-h-[120px]"
            aria-label="Job description"
          />
        )}
        {addError && <p className="m-0 text-sm text-red-600 dark:text-red-400">{addError}</p>}
      </form>

      {feed.inProgress.length > 0 && (
        <div className="flex flex-col gap-2 rounded-lg bg-[var(--color-surface-hover)] p-3">
          <div className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-secondary)]">In progress</div>
          {feed.inProgress.map((p) => (
            <div key={p.requestId} className="text-sm">
              <strong>{p.company}</strong> · {STATUS_TEXT[p.status] ?? p.status}
            </div>
          ))}
        </div>
      )}

      {cards.length === 0 && (
        <div className="card flex flex-col items-start gap-2 p-4">
          <p className="m-0 text-sm font-semibold">No matches yet</p>
          <p className="m-0 text-sm text-[var(--color-text-secondary)]">
            Add a job above and we will show who can refer you to it.
          </p>
        </div>
      )}

      {cards.map((m, i) => {
        const key = matchKey(m);
        const interested = m.interested || notified.has(key);
        return (
          <article key={`${key}|${i}`} className="card flex flex-col gap-2 p-4">
            <div className="flex items-start gap-3">
              <CompanyLogo name={m.company} logoUrl={m.logoUrl} size="sm" />
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="m-0 text-sm font-semibold break-words">{m.title}</h3>
                  {m.fit !== null && (
                    <span className={`badge shrink-0 ${fitClass(m.fit)}`} title="Estimated fit to your resume">{m.fit}% fit</span>
                  )}
                </div>
                <p className="m-0 text-xs text-[var(--color-text-secondary)]">
                  {[m.company, m.location, postedLabel(m.postedAt)].filter(Boolean).join(" · ")}
                </p>
              </div>
            </div>
            <p className="m-0 text-sm text-[var(--color-text-secondary)]">
              {m.insiderCount} verified {m.insiderCount === 1 ? "insider" : "insiders"}
              {m.replyTime ? ` · ${m.replyTime}` : ""}
            </p>
            {m.joiningSoon > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--color-text-tertiary)]">
                <span>{m.joiningSoon} more joining soon</span>
                {interested ? (
                  <span>We&apos;ll tell you when someone joins.</span>
                ) : (
                  <button type="button" onClick={() => notifyMe(m)} className="bg-transparent border-none cursor-pointer p-0 text-xs font-semibold text-[var(--color-primary)] underline">
                    Notify me
                  </button>
                )}
              </div>
            )}
            <div className="flex flex-wrap justify-end gap-2 pt-1">
              {m.url && (
                <a href={m.url} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm no-underline">Details</a>
              )}
              {m.insiderCount > 0 ? (
                <button type="button" onClick={() => setAsking(m)} className="btn btn-primary btn-sm">
                  Ask for a referral
                </button>
              ) : (
                <Link href="/referrals" className="btn btn-secondary btn-sm no-underline">Browse by company</Link>
              )}
            </div>
          </article>
        );
      })}

      {asking && (
        <RequestSheet
          company={asking.company}
          roleTitle={asking.title}
          onCancel={() => setAsking(null)}
          onSent={(text) => {
            setAsking(null);
            onSent(text);
          }}
        />
      )}
    </section>
  );
}
