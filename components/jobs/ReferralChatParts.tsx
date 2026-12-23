"use client";

import { useState } from "react";
import Link from "next/link";
import { closedText, httpsUrl, linkParts, STAGES, stagesDone, type ChatReferral } from "@/lib/chat/referral-stage";

/** Three steps under the header: accepted, link posted, received. */
export function StageSteps({ status }: { status: string }) {
  const done = stagesDone(status);
  if (done === 0) return null;
  return (
    <ol
      aria-label={`Referral progress: step ${done} of ${STAGES.length}`}
      className="m-0 flex shrink-0 list-none gap-2 border-b border-[var(--color-border-light)] bg-[var(--color-surface)] px-4 pb-2.5 pt-2"
    >
      {STAGES.map((label, i) => (
        <li key={label} aria-current={i === done - 1 ? "step" : undefined} className="min-w-0 flex-1">
          <span
            className={`block h-1 rounded-full ${i < done ? "bg-[var(--color-success)]" : "bg-[var(--color-border)]"}`}
          />
          <span
            className={`mt-1 block truncate text-xs ${
              i === done - 1 ? "font-semibold text-[var(--color-text)]" : "text-[var(--color-text-secondary)]"
            }`}
          >
            {label}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** The one next step for this person, above the message box. */
export function NextStep({ referral, onDone }: { referral: ChatReferral; onDone: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(path: "post" | "confirm", body?: object) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/referrals/${referral.id}/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body ?? {}),
        signal: AbortSignal.timeout(20000),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setError(data.error ?? "That didn't work. Try again.");
      else setOpen(false);
      // Also after a refusal: the other person may have moved the referral on.
      await onDone();
    } catch {
      setError("Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const { status, viewer } = referral;
  const canPost = viewer === "giver" && status === "accepted";
  const canConfirm = viewer === "seeker" && status === "referral_posted";

  if (!canPost && !canConfirm) {
    const waiting =
      status === "accepted"
        ? "Next: your referrer posts the referral link here."
        : status === "referral_posted"
          ? "Next: the candidate confirms they received it."
          : null;
    if (!waiting) return null;
    return (
      <p className="m-0 shrink-0 border-t border-[var(--color-border-light)] bg-[var(--color-surface)] px-4 py-2 text-center text-xs text-[var(--color-text-secondary)]">
        {waiting}
      </p>
    );
  }

  return (
    <div className="flex shrink-0 flex-col gap-2 border-t border-[var(--color-border-light)] bg-[var(--color-surface)] px-4 py-3">
      {!open && (
        <button type="button" onClick={() => setOpen(true)} className="btn btn-primary w-full">
          {canPost ? "Post referral link" : "I received the referral"}
        </button>
      )}

      {open && canPost && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run("post", { link });
          }}
          className="flex flex-col gap-2"
        >
          <label htmlFor="referral-link" className="text-sm font-semibold">
            Referral link or code
          </label>
          <input
            id="referral-link"
            autoFocus
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="https://… or a referral code"
            maxLength={500}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            className="input w-full"
          />
          <div className="flex gap-2">
            <button type="button" onClick={() => setOpen(false)} disabled={busy} className="btn btn-ghost flex-1">
              Cancel
            </button>
            <button type="submit" disabled={busy || !link.trim()} className="btn btn-primary flex-1">
              {busy ? "Posting…" : "Post link"}
            </button>
          </div>
        </form>
      )}

      {open && canConfirm && (
        <>
          <p className="m-0 text-sm text-[var(--color-text-secondary)]">
            Confirm only once you have the referral. This completes it and closes the chat.
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={() => setOpen(false)} disabled={busy} className="btn btn-ghost flex-1">
              Not yet
            </button>
            <button type="button" onClick={() => run("confirm")} disabled={busy} className="btn btn-primary flex-1">
              {busy ? "Confirming…" : "Yes, I received it"}
            </button>
          </div>
        </>
      )}

      {error && (
        <p role="alert" className="m-0 text-sm text-[var(--color-error)]">
          {error}
        </p>
      )}
    </div>
  );
}

/** Takes the place of the message box once the referral has ended. */
export function ClosedNotice({ status }: { status: string }) {
  return (
    <div
      className="flex shrink-0 flex-col items-center gap-1 border-t border-[var(--color-border-light)] bg-[var(--color-surface)] px-4 py-3 text-center"
      style={{ paddingBottom: "calc(12px + env(safe-area-inset-bottom, 0px))" }}
    >
      <p className="m-0 text-sm text-[var(--color-text-secondary)]">{closedText(status)}</p>
      <Link href="/referrals" className="py-1 text-sm font-semibold text-[var(--color-primary)]">
        Go to referrals
      </Link>
    </div>
  );
}

/** The posted referral, with Open (links only) and Copy. */
export function ReferralLinkCard({ value }: { value: string }) {
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);
  const href = httpsUrl(value);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied("yes");
    } catch {
      setCopied("failed");
    }
    setTimeout(() => setCopied(null), 2500);
  }

  return (
    <div className="flex w-64 max-w-full flex-col gap-2 pb-1">
      <p className="m-0 text-sm font-semibold">{href ? "Referral link" : "Referral code"}</p>
      <p className="m-0 break-all text-sm">{value}</p>
      <div className="flex gap-2">
        {href && (
          <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="btn btn-primary btn-sm flex-1 no-underline">
            Open
          </a>
        )}
        <button type="button" onClick={copy} className="btn btn-secondary btn-sm flex-1" aria-live="polite">
          {copied === "yes" ? "Copied" : copied === "failed" ? "Select to copy" : "Copy"}
        </button>
      </div>
    </div>
  );
}

/** Message text with tappable https links. */
export function MessageText({ body }: { body: string }) {
  return (
    <p className="m-0 whitespace-pre-wrap break-words text-[14.5px] leading-normal">
      {linkParts(body).map((part, i) =>
        part.href ? (
          <a key={i} href={part.href} target="_blank" rel="noopener noreferrer nofollow" className="underline">
            {part.text}
          </a>
        ) : (
          part.text
        )
      )}
    </p>
  );
}

/** For the professional: the LinkedIn and portfolio links the candidate added to their profile. */
export function CandidateLinks({ links }: { links: { linkedin: string | null; portfolio: string | null } }) {
  const items = [
    ["LinkedIn profile", links.linkedin],
    ["Portfolio", links.portfolio],
  ].filter((i): i is [string, string] => !!i[1]?.startsWith("https://"));
  if (items.length === 0) return null;
  return (
    <div className="mx-auto mb-3 flex w-full max-w-md flex-wrap gap-x-5">
      {items.map(([label, href]) => (
        <a key={label} href={href} target="_blank" rel="noopener noreferrer nofollow" className="py-2 text-sm font-semibold text-[var(--color-primary)]">
          {label}
        </a>
      ))}
    </div>
  );
}
