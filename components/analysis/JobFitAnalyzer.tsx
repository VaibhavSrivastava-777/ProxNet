"use client";

import { useState } from "react";
import Link from "next/link";

type Analysis = {
  company: string;
  title: string;
  fitScore: number;
  strengths: string[];
  gaps: string[];
  missingKeywords: string[];
  resumeTips: string[];
  referralMessage: string;
};
type Result = { company: string; analysis: Analysis; insiderCount: number; outcome: "insiders" | "no_insider" };
type ApiError = { error: string; code?: string };

/** Paste a job link (or text) and see how well your resume fits. Free. */
export function JobFitAnalyzer() {
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [company, setCompany] = useState("");
  const [showText, setShowText] = useState(false);
  const [needCompany, setNeedCompany] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState(false);

  const run = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setLoading(true);
    setError(null);
    setCopied(false);
    try {
      const res = await fetch("/api/job-analysis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, text, company: needCompany ? company : "" }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError({ error: json.error || "Something went wrong. Please try again.", code: json.code });
        if (json.code === "no_job_text") setShowText(true);
        if (json.code === "no_company") setNeedCompany(true);
        return;
      }
      setResult(json as Result);
      setMessage((json as Result).analysis.referralMessage);
    } catch {
      setError({ error: "Network error. Please try again." });
    } finally {
      setLoading(false);
    }
  };

  const copy = async () => {
    await navigator.clipboard.writeText(message);
    setCopied(true);
  };

  if (result) {
    const a = result.analysis;
    return (
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
        <button type="button" onClick={() => setResult(null)} className="self-start bg-transparent border-none p-0 text-sm font-semibold text-[var(--color-primary)] cursor-pointer">
          ← Analyze another job
        </button>

        <section className="card flex items-center justify-between gap-4 p-4 sm:p-5">
          <div className="min-w-0">
            <div className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">{result.company}</div>
            <div className="truncate text-lg font-bold">{a.title || "Job fit"}</div>
          </div>
          <div className="shrink-0 text-center">
            <div className="text-2xl font-bold text-[var(--color-primary)]">{a.fitScore}%</div>
            <div className="text-xs text-[var(--color-text-secondary)]">fit</div>
          </div>
        </section>

        <section className="card flex flex-col gap-4 p-4 sm:p-5">
          <List title="Strengths" items={a.strengths} />
          <List title="Gaps" items={a.gaps} />
          <List title="Missing keywords" items={a.missingKeywords} chips />
          <List title="Resume tips for this role" items={a.resumeTips} />
        </section>

        {result.outcome === "insiders" ? (
          <section className="card flex flex-col gap-3 p-4 sm:p-5">
            <div className="text-sm font-bold">
              {result.insiderCount} verified {result.insiderCount === 1 ? "insider" : "insiders"} here
            </div>
            <p className="m-0 text-sm text-[var(--color-text-secondary)]">
              Ask one of them for a referral. Choose the one you know best.
            </p>
            <Link
              href={`/referrals?company=${encodeURIComponent(result.company)}&role=${encodeURIComponent(a.title || "")}`}
              className="btn btn-primary self-start"
            >
              Request a referral
            </Link>
          </section>
        ) : (
          <section className="card flex flex-col gap-3 p-4 sm:p-5">
            <div className="text-sm font-bold">No verified insider at {result.company} yet</div>
            <p className="m-0 text-sm text-[var(--color-text-secondary)]">
              Send this message to someone at the company. We&apos;ll alert you when a verified insider joins.
            </p>
            <textarea
              className="input min-h-28"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              aria-label="Referral message"
            />
            <div className="flex items-center gap-3">
              <button type="button" onClick={copy} className="btn btn-primary btn-sm">
                {copied ? "Copied" : "Copy message"}
              </button>
              <span className="text-xs text-[var(--color-text-tertiary)]">We&apos;ll alert you when someone joins.</span>
            </div>
          </section>
        )}

        <p className="m-0 text-xs text-[var(--color-text-tertiary)]">
          How we use your resume: <Link href="/privacy#resume-data" className="font-semibold text-[var(--color-primary)]">read the terms</Link>.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <header>
        <h1 className="text-h2 m-0 max-sm:text-lg">Check your job fit</h1>
        <p className="text-caption m-0">Paste a job link. Free. Uses the resume on your profile.</p>
      </header>

      <form onSubmit={run} className="card flex flex-col gap-3 p-4 sm:p-5">
        <label className="flex flex-col gap-1 text-xs font-semibold text-[var(--color-text-secondary)]">
          Job link
          <input
            type="url"
            inputMode="url"
            className="input"
            placeholder="https://…"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
        </label>

        {!showText ? (
          <button type="button" onClick={() => setShowText(true)} className="self-start bg-transparent border-none p-0 text-xs font-semibold text-[var(--color-primary)] cursor-pointer">
            Or paste the job description
          </button>
        ) : (
          <label className="flex flex-col gap-1 text-xs font-semibold text-[var(--color-text-secondary)]">
            Job description
            <textarea
              className="input min-h-32"
              placeholder="Paste the job description here"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </label>
        )}

        {needCompany && (
          <label className="flex flex-col gap-1 text-xs font-semibold text-[var(--color-text-secondary)]">
            Company name
            <input className="input" value={company} onChange={(e) => setCompany(e.target.value)} />
          </label>
        )}

        {error && <div className="alert alert-error">{error.error}</div>}

        <button type="submit" disabled={loading || (!url.trim() && text.trim().length < 200)} className="btn btn-primary w-full">
          {loading ? "Analyzing…" : "Analyze fit"}
        </button>
      </form>
    </div>
  );
}

function List({ title, items, chips }: { title: string; items: string[]; chips?: boolean }) {
  if (items.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <h2 className="text-overline m-0">{title}</h2>
      {chips ? (
        <div className="flex flex-wrap gap-1.5">
          {items.map((i) => (
            <span key={i} className="badge badge-neutral">{i}</span>
          ))}
        </div>
      ) : (
        <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-sm">
          {items.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
