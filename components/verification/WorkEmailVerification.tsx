"use client";

import { useEffect, useState } from "react";
import { suggestCompanyName } from "@/lib/company-name-suggestion";

type Status = {
  verified: boolean;
  /** Verified before, but older than the re-verify window. */
  lapsed: boolean;
  workEmail: string | null;
  domain: string | null;
  company: string | null;
  needsCompany: boolean;
};

type Props = {
  /** "wizard" shows a skip option and calls onDone when finished. "card" is the standalone version. */
  variant?: "card" | "wizard";
  onDone?: (result: { company: string | null; domain: string | null }) => void;
  onSkip?: () => void;
};

/**
 * Work-email verification.
 * Stages: email -> 6-digit code -> (new domain only) company name -> done.
 * The company is entered only after the email is verified, and it is locked once set.
 */
export function WorkEmailVerification({ variant = "card", onDone, onSkip }: Props) {
  const [status, setStatus] = useState<Status | null>(null);
  const [stage, setStage] = useState<"email" | "code" | "company">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    fetch("/api/verification/status", { cache: "no-store" })
      .then((r) => r.json())
      .then((j: Status) => {
        setStatus(j);
        if (j.verified && j.needsCompany) {
          setStage("company");
          setCompanyName(suggestCompanyName(j.domain));
        }
      })
      .catch(() => setStatus({ verified: false, lapsed: false, workEmail: null, domain: null, company: null, needsCompany: false }));
  }, []);

  const post = async (url: string, body: unknown) => {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    return { ok: res.ok, json };
  };

  const finish = (company: string | null, domain: string | null) => {
    setStatus({ verified: true, lapsed: false, workEmail: email || status?.workEmail || null, domain, company, needsCompany: false });
    setMessage({ kind: "ok", text: company ? `Verified. You are now a verified professional at ${company}.` : "Verified." });
    onDone?.({ company, domain });
  };

  const markLeft = async () => {
    const company = status?.company ?? "your company";
    if (!window.confirm(`Clear your verified company (${company})? You can verify a new company afterwards.`)) return;
    setBusy(true);
    setMessage(null);
    const { ok, json } = await post("/api/verification/work-email/left", {});
    setBusy(false);
    if (!ok) return setMessage({ kind: "err", text: json.error || "Could not update your verification." });
    setStatus({ verified: false, lapsed: false, workEmail: null, domain: null, company: null, needsCompany: false });
    setStage("email");
    setEmail("");
    setCode("");
    setMessage({ kind: "ok", text: "Done. Your verified company has been cleared." });
  };

  const sendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    const { ok, json } = await post("/api/verification/work-email/request", { email });
    setBusy(false);
    if (!ok) return setMessage({ kind: "err", text: json.error || "Could not send the code." });
    setStage("code");
    setMessage({ kind: "ok", text: `We sent a 6-digit code to ${email}. It expires in ${json.expiresInMinutes} minutes.` });
  };

  const confirmCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    const { ok, json } = await post("/api/verification/work-email/confirm", { code });
    setBusy(false);
    if (!ok) return setMessage({ kind: "err", text: json.error || "Verification failed." });
    if (json.needsCompany) {
      setStatus((s) => ({ ...(s as Status), verified: true, domain: json.domain, company: null, needsCompany: true }));
      setStage("company");
      setCompanyName(suggestCompanyName(json.domain));
      setMessage({ kind: "ok", text: "Email verified. Confirm your company name. It can't be changed later." });
      return;
    }
    finish(json.company ?? null, json.domain ?? null);
  };

  const saveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    const { ok, json } = await post("/api/verification/work-email/company", { company: companyName });
    setBusy(false);
    if (!ok) return setMessage({ kind: "err", text: json.error || "Could not save the company." });
    finish(json.company, json.domain);
  };

  if (!status) return null;

  // Done (card view): compact summary.
  if (status.verified && !status.needsCompany && variant === "card") {
    return (
      <div className="card flex flex-col gap-2 p-3 text-sm sm:flex-row sm:items-center sm:justify-between">
        <span>
          <strong>Verified professional</strong>
          {status.company ? ` · ${status.company}` : ""}
        </span>
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-[var(--color-text-secondary)]">{status.domain}</span>
          <button
            type="button"
            onClick={markLeft}
            disabled={busy}
            className="bg-transparent border-none cursor-pointer p-0 text-xs font-semibold text-[var(--color-text-secondary)] underline"
          >
            I&apos;ve left this company
          </button>
        </div>
      </div>
    );
  }

  const heading =
    stage === "company" ? "Name your company" : "Verify your work email";
  const body =
    stage === "company"
      ? "Enter the company you work for. You can't change it later, so check the spelling."
      : "Verified professionals can accept referral requests. Use your company email. Personal emails are not accepted.";

  return (
    <section className={variant === "card" ? "card flex flex-col gap-3 p-4" : "flex flex-col gap-4"}>
      <div>
        <h2 className={variant === "card" ? "text-h3 m-0" : "text-h2 m-0"}>{heading}</h2>
        <p className="text-caption m-0 mt-1">{body}</p>
      </div>

      {status.lapsed && stage === "email" && (
        <div className="flex flex-col gap-2 rounded-lg border border-[var(--color-border)] p-3 text-sm">
          <p className="m-0">
            Your verification{status.domain ? ` for ${status.domain}` : ""} is more than 90 days old, so verified access is paused.
            Re-verify with the same company email to restore it.
          </p>
          <button
            type="button"
            onClick={markLeft}
            disabled={busy}
            className="self-start bg-transparent border-none cursor-pointer p-0 text-xs font-semibold text-[var(--color-text-secondary)] underline"
          >
            I&apos;ve left{status.company ? ` ${status.company}` : " this company"}
          </button>
        </div>
      )}

      {stage === "email" && (
        <form onSubmit={sendCode} className="flex flex-col gap-2 sm:flex-row">
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@company.com"
            className="input flex-1"
            autoComplete="email"
          />
          <button type="submit" disabled={busy || !email.trim()} className="btn btn-primary btn-sm">
            {busy ? "Sending…" : "Send code"}
          </button>
        </form>
      )}

      {stage === "code" && (
        <form onSubmit={confirmCode} className="flex flex-col gap-2 sm:flex-row">
          <input
            inputMode="numeric"
            pattern="\d{6}"
            maxLength={6}
            required
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            placeholder="6-digit code"
            className="input flex-1 tracking-widest"
            autoComplete="one-time-code"
          />
          <button type="submit" disabled={busy || code.length !== 6} className="btn btn-primary btn-sm">
            {busy ? "Checking…" : "Verify"}
          </button>
          <button
            type="button"
            onClick={() => {
              setStage("email");
              setCode("");
              setMessage(null);
            }}
            className="btn btn-sm"
          >
            Change email
          </button>
        </form>
      )}

      {stage === "company" && (
        <form onSubmit={saveCompany} className="flex flex-col gap-2 sm:flex-row">
          <input
            required
            minLength={2}
            maxLength={80}
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            placeholder="e.g. Dell Technologies"
            aria-label="Company name"
            className="input flex-1"
            autoComplete="organization"
          />
          <button type="submit" disabled={busy || companyName.trim().length < 2} className="btn btn-primary btn-sm">
            {busy ? "Saving…" : "Save company"}
          </button>
        </form>
      )}

      {message && (
        <p
          role="status"
          className={`m-0 text-sm ${message.kind === "ok" ? "text-[var(--color-primary)]" : "text-red-600 dark:text-red-400"}`}
        >
          {message.text}
        </p>
      )}

      {variant === "wizard" && stage !== "company" && onSkip && (
        <button type="button" onClick={onSkip} className="self-start text-sm font-semibold text-[var(--color-text-secondary)] bg-transparent border-none cursor-pointer p-0">
          Skip for now
        </button>
      )}
    </section>
  );
}
