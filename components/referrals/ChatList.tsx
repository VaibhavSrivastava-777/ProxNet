"use client";

import Link from "next/link";
import useSWR from "swr";
import { CompanyLogo } from "@/components/qa/QuestionList";
import type { ChatSummary } from "@/lib/chat/list";
import { stageLabel } from "@/lib/chat/referral-stage";

const load = async (url: string): Promise<{ chats: ChatSummary[] }> => {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
};

/** Time today, weekday this week, date before that. */
function whenText(iso: string): string {
  const date = new Date(iso);
  const today = new Date();
  if (date.toDateString() === today.toDateString()) {
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  const days = (today.getTime() - date.getTime()) / (24 * 60 * 60 * 1000);
  return days < 6
    ? date.toLocaleDateString(undefined, { weekday: "short" })
    : date.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/** Every referral chat, latest activity first. */
export function ChatList() {
  const { data, error } = useSWR("/api/chats", load, { refreshInterval: 10000, revalidateOnFocus: true });
  const chats = data?.chats;

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-h2 m-0">Chats</h1>

      {error && !chats && (
        <p role="status" className="m-0 text-sm text-[var(--color-text-secondary)]">
          Couldn&apos;t load your chats. Trying again…
        </p>
      )}
      {!error && !chats && (
        <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading chats">
          {[0, 1, 2].map((i) => (
            <div key={i} className="card h-20 animate-pulse" />
          ))}
        </div>
      )}
      {chats?.length === 0 && (
        <div className="card flex flex-col items-start gap-3 p-4">
          <p className="m-0 text-sm text-[var(--color-text-secondary)]">
            No chats yet. One opens when a referral request or offer is accepted.
          </p>
          <Link href="/referrals" className="btn btn-primary btn-sm no-underline">
            Go to referrals
          </Link>
        </div>
      )}

      {!!chats?.length && (
        <ul className="card m-0 list-none divide-y divide-[var(--color-border-light)] overflow-hidden p-0">
          {chats.map((c) => (
            <li key={c.threadId}>
              <Link
                href={`/jobs/chat/${c.threadId}`}
                className="flex items-center gap-3 p-4 text-inherit no-underline transition-colors hover:bg-[var(--color-surface-hover)]"
              >
                <CompanyLogo company={c.company} size={44} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">
                    <span className={`min-w-0 flex-1 truncate text-base ${c.unread ? "font-bold" : "font-semibold"}`}>{c.name}</span>
                    <span className="shrink-0 text-xs text-[var(--color-text-tertiary)]">{whenText(c.at)}</span>
                  </span>
                  <span className="block truncate text-xs text-[var(--color-text-secondary)]">
                    {[c.roleTitle, c.company, stageLabel(c.status)].filter(Boolean).join(" · ")}
                  </span>
                  <span className="mt-0.5 flex items-center gap-2">
                    <span className={`min-w-0 flex-1 truncate text-sm ${c.unread ? "font-semibold text-[var(--color-text)]" : "text-[var(--color-text-secondary)]"}`}>
                      {c.preview}
                    </span>
                    {c.unread > 0 && (
                      <span
                        aria-label={`${c.unread} unread`}
                        className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-[var(--color-primary)] px-1.5 text-xs font-bold text-white"
                      >
                        {c.unread > 99 ? "99+" : c.unread}
                      </span>
                    )}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
