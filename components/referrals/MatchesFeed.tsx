"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { RequestSheet } from "@/components/referrals/RequestSheet";
import { NotesBlock, useFitNotes } from "@/components/referrals/FitNotes";
import { Avatar, CompanyTile, PillButton, Tick } from "@/components/referrals/ui";

type Person = { id: string; name: string | null; title: string | null; verified: boolean };
type Match = {
  jobId: string | null;
  title: string;
  company: string;
  location: string | null;
  url: string | null;
  postedAt: string | null;
  fit: number | null;
  insiderCount: number;
  people?: Person[];
  replyTime: string | null;
  domain: string | null;
  joiningSoon: number;
  interested: boolean;
};
type InProgress = { company: string; status: string; requestId: string };
type Feed = { hasResume: boolean; rankingAvailable: boolean; matches: Match[]; inProgress: InProgress[]; hasMore?: boolean };
const PAGE = 8;

function postedLabel(iso: string | null): string | null {
  if (!iso) return null;
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (days <= 0) return "Today";
  return `${days}d ago`;
}

const matchKey = (m: Match) => `${m.company.toLowerCase()}|${m.title.toLowerCase()}`;

/**
 * Jobs home for someone looking: every role with the professionals at that company, verified or not,
 * and one action. Verified people can refer you now; unverified ones cannot yet, so the action is "Notify me".
 */
export function MatchesFeed({ onSent, onOpenActivity, refreshKey = 0 }: { onSent: (text: string) => void; onOpenActivity?: () => void; refreshKey?: number }) {
  const [feed, setFeed] = useState<Feed | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const [asking, setAsking] = useState<Match | null>(null);
  const [added, setAdded] = useState<Match[]>([]);
  const [notified, setNotified] = useState<Set<string>>(new Set());
  const [showAdd, setShowAdd] = useState(false);
  const [jobUrl, setJobUrl] = useState("");
  const [jobText, setJobText] = useState("");
  const [needsText, setNeedsText] = useState(false);
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/referrals/matches?limit=${PAGE}`, { cache: "no-store" })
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

  // Background refresh when the tab is reopened. Skipped once the person has paged further, so the list never shrinks.
  const loadedCount = feed?.matches.length ?? 0;
  useEffect(() => {
    if (refreshKey === 0 || loadedCount > PAGE) return;
    let cancelled = false;
    fetch(`/api/referrals/matches?limit=${PAGE}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j: Feed) => {
        if (!cancelled) setFeed(j);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // Only a new refresh key should retrigger this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey]);

  const loadMore = async () => {
    if (!feed) return;
    setLoadingMore(true);
    try {
      const res = await fetch(`/api/referrals/matches?limit=${PAGE}&offset=${feed.matches.length}`, { cache: "no-store" });
      if (res.ok) {
        const j: Feed = await res.json();
        setFeed({ ...feed, matches: [...feed.matches, ...j.matches], hasMore: j.hasMore });
      }
    } finally {
      setLoadingMore(false);
    }
  };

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
      if (json.code === "no_job_text") setNeedsText(true);
      return setAddError(json.error || "Could not check that job.");
    }
    setAdded((list) => [json.match as Match, ...list]);
    setJobUrl("");
    setJobText("");
    setNeedsText(false);
    setShowAdd(false);
  };

  const notifyMe = async (m: Match) => {
    const res = await fetch("/api/referrals/interest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ company: m.company, on: true }),
    });
    if (res.ok) setNotified((s) => new Set(s).add(matchKey(m)));
  };

  if (failed) return <p className="m-0 text-sm text-[var(--color-text-tertiary)]">Jobs are unavailable right now. Try again soon.</p>;
  if (!feed) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading jobs">
        {[0, 1, 2].map((i) => (
          <div key={i} className="card h-44 animate-pulse" />
        ))}
      </div>
    );
  }

  const all = [...added, ...feed.matches];
  const cards = all;

  return (
    <section className="flex flex-col gap-4" aria-label="Jobs">
      <div className="flex items-center gap-2 overflow-x-auto">
        <p className="m-0 text-sm text-[var(--color-text-secondary)]">At companies with a verified professional</p>
        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="ml-auto min-h-[36px] cursor-pointer whitespace-nowrap border-none bg-transparent px-1 text-sm font-semibold text-[var(--color-primary)]"
        >
          {showAdd ? "Close" : "+ Add a job"}
        </button>
      </div>

      {showAdd && (
        <form onSubmit={addJob} className="card flex flex-col gap-2 p-4" aria-label="Add a job">
          <input
            type="url"
            value={jobUrl}
            onChange={(e) => setJobUrl(e.target.value)}
            placeholder="Paste a job link"
            aria-label="Job link"
            className="input"
          />
          {needsText && (
            <textarea
              value={jobText}
              onChange={(e) => setJobText(e.target.value)}
              placeholder="We couldn't read that link. Paste the job description here."
              className="input min-h-[120px]"
              aria-label="Job description"
            />
          )}
          {addError && <p className="m-0 text-sm text-red-600 dark:text-red-400">{addError}</p>}
          <PillButton submit disabled={adding || !jobUrl.trim()}>
            {adding ? "Checking…" : "Find who can refer me"}
          </PillButton>
        </form>
      )}

      {feed.inProgress.length > 0 && (
        <button
          type="button"
          onClick={onOpenActivity}
          className="flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-2 rounded-xl border-none bg-[var(--color-surface-hover)] px-4 py-3 text-left text-sm"
        >
          <span>
            <strong>{feed.inProgress.length}</strong> referral{feed.inProgress.length === 1 ? "" : "s"} in progress
          </span>
          <span className="font-semibold text-[var(--color-primary)]">View ›</span>
        </button>
      )}

      {cards.length === 0 && (
        <div className="card flex flex-col items-start gap-2 p-4">
          <p className="m-0 text-sm font-semibold">{all.length === 0 ? "No jobs to show yet" : "Nothing here yet"}</p>
          <p className="m-0 text-sm text-[var(--color-text-secondary)]">
            {all.length === 0
              ? "Add a job link and we will show who can refer you to it."
              : "No verified professional is at these companies yet. Switch to All jobs to be told when someone joins."}
          </p>
        </div>
      )}

      {cards.map((m, i) => (
        <JobCard
          key={`${matchKey(m)}|${i}`}
          m={m}
          interested={m.interested || notified.has(matchKey(m))}
          onAsk={() => setAsking(m)}
          onNotify={() => notifyMe(m)}
        />
      ))}

      {feed.hasMore && (
        <PillButton variant="outline" disabled={loadingMore} onClick={loadMore} className="self-center">
          {loadingMore ? "Loading…" : "Show more jobs"}
        </PillButton>
      )}

      <Link href="/analyze" className="self-center py-2 text-sm font-semibold text-[var(--color-primary)] no-underline">
        Check how well you fit a job
      </Link>

      {asking && (
        <RequestSheet
          company={asking.company}
          roleTitle={asking.title}
          jobId={asking.jobId}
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

function JobCard({ m, interested, onAsk, onNotify }: { m: Match; interested: boolean; onAsk: () => void; onNotify: () => void }) {
  const notes = useFitNotes(m.jobId)["self"];
  const people = (m.people ?? []).filter((p) => p.verified);
  const lead = people[0];
  const when = postedLabel(m.postedAt);
  return (
    <article className="card flex flex-col gap-3 p-4">
      <div className="flex items-start gap-3">
        <CompanyTile name={m.company} />
        <div className="min-w-0 flex-1">
          <h3 className="m-0 text-base font-semibold break-words">{m.title}</h3>
          <p className="m-0 text-sm text-[var(--color-text-secondary)] break-words">
            {[m.company, m.location, when].filter(Boolean).join(" · ")}
          </p>
        </div>
        {m.fit !== null && (
          <span className="shrink-0 rounded-full bg-[var(--color-success-bg)] px-2.5 py-1 text-xs font-bold text-[var(--color-success)]" title="Estimated fit to your resume">
            {m.fit}%
          </span>
        )}
      </div>

      {m.jobId && <NotesBlock notes={notes} />}

      {lead && (
        <div className="flex items-center gap-3 border-t border-[var(--color-border-light)] pt-3">
          <div className="flex -space-x-2">
            {people.slice(0, 3).map((p) => (
              <span key={p.id} className="rounded-full ring-2 ring-[var(--color-surface)]">
                <Avatar name={p.name ?? p.title ?? "Professional"} size={36} />
              </span>
            ))}
          </div>
          <div className="min-w-0 flex-1">
            <p className="m-0 flex items-center gap-1 text-sm font-semibold">
              <span className="truncate">{lead.name ?? lead.title ?? "Professional"}</span>
              <Tick />
              {m.insiderCount > 1 && <span className="shrink-0 font-normal text-[var(--color-text-secondary)]">+{m.insiderCount - 1}</span>}
            </p>
            <p className="m-0 truncate text-xs text-[var(--color-text-secondary)]">
              {[lead.name ? lead.title : null, m.replyTime].filter(Boolean).join(" · ") || `Works at ${m.company}`}
            </p>
          </div>
        </div>
      )}

      <div className="flex items-center gap-2">
        {m.insiderCount > 0 ? (
          <PillButton onClick={onAsk} className="flex-1">Ask for a referral</PillButton>
        ) : interested ? (
          <span className="flex-1 text-center text-sm text-[var(--color-text-secondary)]">We&apos;ll tell you when someone verifies.</span>
        ) : (
          <PillButton variant="outline" onClick={onNotify} className="flex-1">Notify me</PillButton>
        )}
        {m.url && (
          <a href={m.url} target="_blank" rel="noreferrer" className="inline-flex min-h-[44px] items-center px-2 text-sm font-semibold text-[var(--color-primary)] no-underline">
            Job
          </a>
        )}
      </div>
    </article>
  );
}
