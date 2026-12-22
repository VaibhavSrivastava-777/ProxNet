"use client";

import { useEffect, useState } from "react";
import { suggestCompanyName } from "@/lib/company-name-suggestion";
import { trackOnboardingStep, WORK_CODE_ADDRESS_KEY } from "@/lib/onboarding-track";
import { Avatar, Tick } from "@/components/referrals/ui";

type Pending = { domain: string; sentAt: string; expiresAt: string };
type Status = {
  verified: boolean;
  /** Verified before, but older than the re-verify window. */
  lapsed: boolean;
  domain: string | null;
  company: string | null;
  needsCompany: boolean;
  /** A code that was sent and still works. */
  pending?: Pending | null;
  /** What other members see. `name` is null while it is hidden. */
  preview?: { title: string | null; name: string | null } | null;
};
type Problem = string | undefined;

type Props = {
  /** "wizard" is the step inside profile setup. "card" is the standalone version. */
  variant?: "card" | "wizard";
  onDone?: (result: { company: string | null; domain: string | null }) => void;
};

const NOT_VERIFIED: Status = { verified: false, lapsed: false, domain: null, company: null, needsCompany: false };
const RESEND_AFTER_S = 30;

/**
 * The address is kept on this device only, and only while its code is valid, so that leaving the app to read
 * the email does not lose it. The server does not store addresses and cannot give it back.
 */
function rememberAddress(email: string, expiresAt: string) {
  try {
    localStorage.setItem(WORK_CODE_ADDRESS_KEY, JSON.stringify({ email, expiresAt }));
  } catch {}
}
function recallAddress(domain: string): string {
  try {
    const saved = JSON.parse(localStorage.getItem(WORK_CODE_ADDRESS_KEY) ?? "null") as { email?: string; expiresAt?: string } | null;
    if (!saved?.email) return "";
    if (Date.parse(saved.expiresAt ?? "") > Date.now() && saved.email.toLowerCase().endsWith(`@${domain}`)) return saved.email;
    localStorage.removeItem(WORK_CODE_ADDRESS_KEY);
  } catch {}
  return "";
}
function forgetAddress() {
  try {
    localStorage.removeItem(WORK_CODE_ADDRESS_KEY);
  } catch {}
}

/**
 * Work-email verification.
 * Stages: email -> 6-digit code -> (new domain only) company name -> done.
 * The company is entered only after the email is verified, and it is locked once set.
 */
export function WorkEmailVerification({ variant = "card", onDone }: Props) {
  const [status, setStatus] = useState<Status | null>(null);
  const [stage, setStage] = useState<"email" | "code" | "company">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [pending, setPending] = useState<Pending | null>(null);
  const [companyName, setCompanyName] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "err"; text: string; problem?: Problem } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/verification/status", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<Status>) : NOT_VERIFIED))
      .catch(() => NOT_VERIFIED)
      .then((j) => {
        if (cancelled) return;
        setStatus(j);
        if (j.verified && j.needsCompany) {
          setStage("company");
          setCompanyName(suggestCompanyName(j.domain));
        } else if (j.pending) {
          // Back from reading the email: carry on at the code.
          setPending(j.pending);
          setEmail(recallAddress(j.pending.domain));
          setStage("code");
        }
        if (!j.verified) trackOnboardingStep("verify_seen");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Runs again when the page is shown after being kept in the background, and is undone when it is hidden.
  const formOpen = !!status && (!status.verified || status.needsCompany);
  useEffect(() => {
    if (!formOpen) return;
    document.documentElement.dataset.confirmingWork = "1";
    return () => {
      delete document.documentElement.dataset.confirmingWork;
    };
  }, [formOpen]);

  const post = async (url: string, body: unknown) => {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      return { ok: res.ok, json };
    } catch {
      return { ok: false, json: { error: "You seem to be offline. Check your connection and try again." } };
    }
  };

  const finish = (company: string | null, domain: string | null) => {
    forgetAddress();
    setStatus((s) => ({ ...(s ?? NOT_VERIFIED), verified: true, lapsed: false, domain, company, needsCompany: false, pending: null }));
    setMessage(null);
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
    setStatus((s) => ({ ...NOT_VERIFIED, preview: s?.preview }));
    setStage("email");
    setEmail("");
    setCode("");
    setMessage({ kind: "ok", text: "Done. Your verified company has been cleared." });
  };

  const sendCode = async (resend = false) => {
    const address = email.trim();
    setBusy(true);
    setMessage(null);
    const { ok, json } = await post("/api/verification/work-email/request", { email: address });
    setBusy(false);
    if (!ok) return setMessage({ kind: "err", text: json.error || "Could not send the code.", problem: json.problem });
    const now = Date.now();
    const next = {
      domain: address.split("@")[1]?.toLowerCase() ?? "",
      sentAt: new Date(now).toISOString(),
      expiresAt: new Date(now + json.expiresInMinutes * 60 * 1000).toISOString(),
    };
    rememberAddress(address, next.expiresAt);
    setPending(next);
    setCode("");
    setStage("code");
    if (resend) setMessage({ kind: "ok", text: "New code sent. Only the newest code works." });
  };

  const confirmCode = async (value: string) => {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    const { ok, json } = await post("/api/verification/work-email/confirm", { code: value });
    setBusy(false);
    if (!ok) {
      setCode("");
      return setMessage({ kind: "err", text: json.error || "Verification failed.", problem: json.problem });
    }
    if (json.needsCompany) {
      forgetAddress();
      setStatus((s) => ({ ...(s ?? NOT_VERIFIED), verified: true, domain: json.domain, company: null, needsCompany: true }));
      setStage("company");
      setCompanyName(suggestCompanyName(json.domain));
      return;
    }
    finish(json.company ?? null, json.domain ?? null);
  };

  const saveCompany = async () => {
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

  const typedDomain = email.split("@")[1]?.trim().toLowerCase() ?? "";
  const previewCompany =
    status.company || (/^[^\s@]+\.[^\s@]{2,}$/.test(typedDomain) ? suggestCompanyName(typedDomain) : "") || "Your company";
  const Heading = variant === "card" ? "h2" : "h4";

  return (
    <section className={`flex flex-col gap-4 ${variant === "card" ? "card p-4" : ""}`} aria-label="Work email verification">
      <div>
        <Heading className="text-h3 m-0">
          {stage === "email" ? "Confirm where you work" : stage === "code" ? "Check your work inbox" : "Name your company"}
        </Heading>
        <p className="m-0 mt-1 text-sm text-[var(--color-text-secondary)]">
          {stage === "email" &&
            "A quick code shows candidates that you really work there, so you can refer people. You don't need this to ask for a referral."}
          {stage === "code" && (
            <>
              We sent a 6-digit code to <strong className="break-all text-[var(--color-text)]">{email || `your ${pending?.domain ?? "work"} address`}</strong>.
            </>
          )}
          {stage === "company" &&
            "Your email is confirmed. Check the name below, because colleagues who join later will share it. If you change jobs, you can clear it and confirm your new company."}
        </p>
      </div>

      {status.lapsed && stage === "email" && (
        <div className="flex flex-col gap-2 rounded-lg border border-[var(--color-border)] p-3 text-sm">
          <p className="m-0">
            It&apos;s been over 90 days, so we need to check you still work at {status.company || status.domain || "your company"}. Use an email on the
            same company address{status.domain ? ` (${status.domain})` : ""}.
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
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendCode();
            }}
            className="flex flex-col gap-2 sm:flex-row"
          >
            <input
              type="email"
              inputMode="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              required
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (e.target.value.trim()) trackOnboardingStep("verify_typing");
              }}
              placeholder="you@company.com"
              aria-label="Work email"
              className="input min-h-11 flex-1"
              autoComplete="email"
            />
            <button type="submit" disabled={busy || !email.trim()} className="btn btn-primary min-h-11">
              {busy ? "Sending…" : "Send code"}
            </button>
          </form>
          <Message message={message} />
          {message?.problem === "personal_email" && (
            <p className="m-0 text-sm text-[var(--color-text-secondary)]">
              No company email? You can still ask for referrals. This step is only for people who want to refer others.
            </p>
          )}

          <ul className="m-0 flex list-none flex-col gap-2 p-0 text-sm">
            <Assurance title="We don't save your address">We send a code, then keep only your company&apos;s domain.</Assurance>
            <Assurance title="We never contact your employer">No message goes to HR or your manager.</Assurance>
            <Assurance title="No member sees your email">Not even people you refer.</Assurance>
          </ul>

          <div className="rounded-xl bg-[var(--color-surface-secondary)] p-3">
            <p className="m-0 mb-2 text-xs font-semibold text-[var(--color-text-secondary)]">What other members will see</p>
            <div className="flex items-center gap-3">
              <Avatar name={status.preview?.name ?? status.preview?.title ?? "Professional"} size={40} />
              <div className="min-w-0">
                <p className="m-0 flex items-center gap-1 text-sm font-semibold">
                  <span className="break-words">{status.preview?.name ?? status.preview?.title ?? "Professional"}</span>
                  <Tick />
                </p>
                <p className="m-0 text-xs text-[var(--color-text-secondary)] break-words">
                  {[status.preview?.name ? status.preview.title : null, previewCompany].filter(Boolean).join(" · ")}
                </p>
              </div>
            </div>
            <p className="m-0 mt-2 text-xs text-[var(--color-text-secondary)]">
              {status.preview?.name
                ? "You chose to show your name. You can change that in Profile."
                : "Your name stays hidden until a referral is accepted."}
            </p>
          </div>

          <details className="text-sm text-[var(--color-text-secondary)]">
            <summary className="cursor-pointer font-semibold text-[var(--color-text)]">The full picture</summary>
            <ul className="m-0 mt-2 flex list-disc flex-col gap-1.5 pl-5">
              <li>Your company&apos;s IT team may be able to see the code email, like any email you get at work. It says ProxNet and a code, and doesn&apos;t mention jobs or referrals.</li>
              <li>Colleagues on ProxNet can see that someone with your job title works there. In a small team they might guess it&apos;s you.</li>
              <li>In place of your address we keep a scrambled fingerprint, so it can&apos;t be used for a second account. The service that delivers our email may keep its own delivery record for a while.</li>
              <li>We ask for a new code after 90 days, to check you still work there.</li>
            </ul>
          </details>
        </>
      )}

      {stage === "code" && pending && (
        <CodeStep
          key={pending.sentAt}
          pending={pending}
          code={code}
          setCode={setCode}
          busy={busy}
          canResend={!!email.trim()}
          problem={message?.problem}
          onConfirm={confirmCode}
          onResend={() => sendCode(true)}
          onChangeEmail={() => {
            setStage("email");
            setCode("");
            setMessage(null);
          }}
        >
          <Message message={message} />
        </CodeStep>
      )}

      {stage === "company" && (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void saveCompany();
            }}
            className="flex flex-col gap-2 sm:flex-row"
          >
            <input
              required
              minLength={2}
              maxLength={80}
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="e.g. Dell Technologies"
              aria-label="Company name"
              className="input min-h-11 flex-1"
              autoComplete="organization"
            />
            <button type="submit" disabled={busy || companyName.trim().length < 2} className="btn btn-primary min-h-11">
              {busy ? "Saving…" : "Save company"}
            </button>
          </form>
          <Message message={message} />
        </>
      )}
    </section>
  );
}

function Message({ message }: { message: { kind: "ok" | "err"; text: string } | null }) {
  if (!message) return null;
  return (
    <p role="status" className={`m-0 text-sm ${message.kind === "ok" ? "text-[var(--color-primary)]" : "text-red-600 dark:text-red-400"}`}>
      {message.text}
    </p>
  );
}

function Assurance({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-2.5">
      <svg viewBox="0 0 20 20" width="18" height="18" fill="none" aria-hidden="true" className="mt-0.5 shrink-0 text-[var(--color-success)]">
        <path d="M10 2l6.5 2.5v5c0 4-2.7 7-6.5 8.5-3.8-1.5-6.5-4.5-6.5-8.5v-5L10 2z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M7 10l2.2 2.2L13.2 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span>
        <span className="font-semibold">{title}.</span> <span className="text-[var(--color-text-secondary)]">{children}</span>
      </span>
    </li>
  );
}

function CodeStep({
  pending,
  code,
  setCode,
  busy,
  canResend,
  problem,
  onConfirm,
  onResend,
  onChangeEmail,
  children,
}: {
  pending: Pending;
  code: string;
  setCode: (v: string) => void;
  busy: boolean;
  /** False when the address is not known on this device, so it has to be typed again. */
  canResend: boolean;
  problem: Problem;
  onConfirm: (code: string) => void;
  onResend: () => void;
  onChangeEmail: () => void;
  children: React.ReactNode;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const wait = Math.ceil(RESEND_AFTER_S - (now - Date.parse(pending.sentAt)) / 1000);
  const expired = now >= Date.parse(pending.expiresAt) || problem === "expired" || problem === "too_many_attempts";
  const showHelp = wait <= 0;
  useEffect(() => {
    if (showHelp) trackOnboardingStep("verify_help");
  }, [showHelp]);

  const link = "min-h-[32px] cursor-pointer border-none bg-transparent p-0 text-sm font-semibold text-[var(--color-primary)] disabled:cursor-default disabled:text-[var(--color-text-tertiary)]";

  return (
    <>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onConfirm(code);
        }}
        className="flex flex-col gap-2 sm:flex-row"
      >
        <input
          inputMode="numeric"
          required
          value={code}
          disabled={expired}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, "").slice(0, 6);
            setCode(digits);
            if (digits.length === 6 && digits !== code) onConfirm(digits);
          }}
          placeholder="6-digit code"
          aria-label="6-digit code"
          className="input min-h-11 flex-1 text-center text-lg tracking-[0.4em] placeholder:text-sm placeholder:tracking-normal"
          autoComplete="one-time-code"
        />
        <button type="submit" disabled={busy || expired || code.length !== 6} className="btn btn-primary min-h-11">
          {busy ? "Checking…" : "Confirm"}
        </button>
      </form>
      {children}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <button type="button" onClick={canResend ? onResend : onChangeEmail} disabled={busy || (!expired && wait > 0)} className={link}>
          {!expired && wait > 0 ? `Send again in ${wait}s` : "Send a new code"}
        </button>
        <button type="button" onClick={onChangeEmail} disabled={busy} className={link}>
          Change email
        </button>
      </div>

      {expired ? (
        <p className="m-0 text-sm text-[var(--color-text-secondary)]">This code no longer works. Send a new one to carry on.</p>
      ) : (
        <p className="m-0 text-sm text-[var(--color-text-secondary)]">
          Works until {new Date(pending.expiresAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}. You can close the app to read
          the email. We&apos;ll bring you back here.
        </p>
      )}

      {showHelp && !expired && (
        <div className="rounded-xl bg-[var(--color-surface-secondary)] p-3 text-sm">
          <p className="m-0 mb-1.5 font-semibold">Not there yet?</p>
          <ul className="m-0 flex list-disc flex-col gap-1.5 pl-5 text-[var(--color-text-secondary)]">
            <li>Look in Junk, Spam, Quarantine or the Other tab for &ldquo;ProxNet&rdquo;.</li>
            <li>Some companies hold emails from new senders for a few minutes.</li>
            <li>No work email on this phone? Read the code on your work computer and type it here.</li>
          </ul>
        </div>
      )}
    </>
  );
}
