"use client";

import { useEffect, useState } from "react";

type Giver = { id: string; name: string; title: string | null };
const NOTE_MAX = 200;

/** Copies an invite message with a ProxNet link, for anyone at the company to respond (PRD D3). */
function InviteButton({ company, roleTitle }: { company: string; roleTitle: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    const link = typeof window !== "undefined" ? `${window.location.origin}/referrals` : "/referrals";
    const text = `Hi, I'm looking for a ${roleTitle} role at ${company}. If you work there, would you be open to referring me? You can respond here: ${link}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <button type="button" onClick={copy} className="btn btn-secondary btn-sm self-start">
      {copied ? "Invite copied" : `Invite someone at ${company}`}
    </button>
  );
}

/**
 * Seeker asks a verified insider for a referral. The seeker picks the insider (or the best match),
 * and reviews and edits the message before it is sent (UX review item 13).
 */
export function RequestSheet({
  company,
  roleTitle,
  jobId,
  onCancel,
  onSent,
}: {
  company: string;
  roleTitle: string;
  jobId: string | null;
  onCancel: () => void;
  onSent: (text: string) => void;
}) {
  const [givers, setGivers] = useState<Giver[] | null>(null);
  const [giverId, setGiverId] = useState<string>("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/referrals/givers?company=${encodeURIComponent(company)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j: { givers?: Giver[] }) => {
        if (cancelled) return;
        const list = j.givers ?? [];
        setGivers(list);
        setGiverId(list[0]?.id ?? "");
      })
      .catch(() => {
        if (!cancelled) setGivers([]);
      });
    return () => {
      cancelled = true;
    };
  }, [company]);

  const chosen = givers?.find((g) => g.id === giverId) ?? null;
  const greeting = chosen ? `Hi ${chosen.name.split(" ")[0]}, ` : "Hi, ";
  // Filled in when the seeker has not edited the message yet.
  const defaultNote = `I'm interested in the ${roleTitle} role at ${company}. Would you be open to referring me? Thank you.`;
  const message = note || defaultNote;

  const send = async () => {
    setSending(true);
    setError(null);
    const res = await fetch("/api/referrals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ giverId, roleTitle, jobId, note: message }),
    });
    const json = await res.json().catch(() => ({}));
    setSending(false);
    if (!res.ok) return setError(json.error || "Could not send the request.");
    onSent(`Request sent to a professional at ${company}.`);
  };

  return (
    <div className="fixed inset-0 z-[2000] flex items-end justify-center bg-black/40 p-4 sm:items-center" onClick={onCancel}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="request-sheet-title"
        onClick={(e) => e.stopPropagation()}
        className="card flex max-h-[calc(100dvh-2rem)] w-full max-w-md flex-col gap-3 overflow-y-auto p-5"
      >
        <div className="min-w-0">
          <h2 id="request-sheet-title" className="text-h3 m-0">Ask for a referral</h2>
          <p className="m-0 text-sm text-[var(--color-text-secondary)] break-words">
            {roleTitle} at {company}
          </p>
        </div>

        {givers === null && <p className="m-0 text-sm text-[var(--color-text-tertiary)]">Finding professionals…</p>}
        {givers !== null && givers.length === 0 && (
          <div className="flex flex-col gap-2">
            <p className="m-0 text-sm text-[var(--color-text-secondary)]">
              No verified professionals at {company} are available yet. Invite a former colleague to join and refer you.
            </p>
            <InviteButton company={company} roleTitle={roleTitle} />
          </div>
        )}

        {givers && givers.length > 0 && (
          <>
            <fieldset className="flex flex-col gap-2 border-0 p-0 m-0">
              <legend className="mb-1 text-sm font-semibold">Ask</legend>
              {givers.map((g, i) => (
                <label key={g.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-[var(--color-border)] px-3 py-2 text-sm">
                  <input type="radio" name="giver" checked={giverId === g.id} onChange={() => setGiverId(g.id)} />
                  <span className="min-w-0">
                    <span className="font-semibold">{g.name}</span>
                    {g.title ? <span className="text-[var(--color-text-secondary)]"> · {g.title}</span> : null}
                    {i === 0 && <span className="ml-2 badge badge-success">Best match</span>}
                  </span>
                </label>
              ))}
            </fieldset>

            <div className="flex flex-col gap-1">
              <label htmlFor="request-note" className="text-sm font-semibold">Message preview</label>
              <p className="m-0 text-xs text-[var(--color-text-tertiary)]">This is what they will read. Edit it if you like. The job link and your fit score are added for them.</p>
              <div className="rounded-lg bg-[var(--color-surface-hover)] p-3 text-sm text-[var(--color-text-secondary)]">
                {greeting}{message}
              </div>
              <textarea
                id="request-note"
                className="input min-h-[96px]"
                value={note}
                onChange={(e) => setNote(e.target.value.slice(0, NOTE_MAX))}
                placeholder={defaultNote}
                maxLength={NOTE_MAX}
                aria-label="Edit your message"
              />
              <p className="m-0 text-right text-xs text-[var(--color-text-tertiary)]">{NOTE_MAX - note.length} left</p>
            </div>
          </>
        )}

        {error && <p className="m-0 text-sm text-red-600 dark:text-red-400">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onCancel} disabled={sending} className="btn btn-secondary btn-sm">
            Cancel
          </button>
          <button type="button" onClick={send} disabled={sending || !giverId} className="btn btn-primary btn-sm">
            {sending ? "Sending…" : "Send request"}
          </button>
        </div>
      </div>
    </div>
  );
}
