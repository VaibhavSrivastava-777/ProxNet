"use client";

import { useState } from "react";
import type { ThreadInfo } from "@/lib/chat/use-job-chat";

/** Two-step identity reveal, only for the older anonymous job chats. */
export function RevealBanner({ threadId, thread, onDone }: { threadId: string; thread: ThreadInfo; onDone: () => Promise<void> }) {
  const [revealing, setRevealing] = useState(false);
  const { otherContact } = thread;

  async function handleReveal() {
    if (revealing) return;
    setRevealing(true);
    try {
      const res = await fetch("/api/jobs/reveal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ threadId }),
      });
      if (res.ok) await onDone();
    } finally {
      setRevealing(false);
    }
  }

  return (
    <>
      {thread.status !== "revealed" && !thread.myRevealAgreed && (
        <div className="mx-3 mt-2 p-2.5 rounded-xl bg-purple-500/10 border border-purple-500/25 flex items-center justify-between gap-3 shrink-0 animate-fadeIn">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-base shrink-0">🤝</span>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-purple-900 dark:text-purple-200 m-0 truncate">Ready to reveal identities?</p>
              <p className="text-[11px] text-purple-700 dark:text-purple-300 m-0 truncate">Share LinkedIn / contact details when both agree</p>
            </div>
          </div>
          <button 
            onClick={handleReveal} 
            disabled={revealing} 
            className="btn btn-xs btn-primary px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 cursor-pointer shadow-xs"
          >
            {revealing ? "Sharing..." : "Reveal Identity"}
          </button>
        </div>
      )}

      {thread.status === "reveal_pending" && thread.myRevealAgreed && (
        <div className="mx-3 mt-2 p-2.5 rounded-xl bg-[var(--color-surface-secondary)] border border-[var(--color-border-light)] flex items-center gap-2 text-xs text-[var(--color-text-secondary)] shrink-0 animate-fadeIn">
          <span className="spinner-sm text-primary shrink-0" />
          <span>You agreed to reveal. Waiting for the other party to accept...</span>
        </div>
      )}

      {thread.status === "revealed" && (
        <div className="mx-3 mt-2 p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-between gap-2 text-xs shrink-0 animate-fadeIn">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-emerald-600 dark:text-emerald-400 font-bold shrink-0">✅ Identities Revealed:</span>
            {otherContact && (
              <span className="truncate text-emerald-800 dark:text-emerald-200 font-medium">
                {otherContact.includes("linkedin.com") ? (
                  <a href={otherContact} target="_blank" rel="noopener noreferrer" className="underline font-semibold text-primary">
                    View LinkedIn Profile ↗
                  </a>
                ) : (
                  otherContact
                )}
              </span>
            )}
          </div>
        </div>
      )}

    </>
  );
}
