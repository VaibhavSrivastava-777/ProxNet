"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useJobChat } from "@/lib/chat/use-job-chat";
import { useStickToBottom } from "@/lib/chat/use-stick-to-bottom";
import { readDraft, saveDraft } from "@/lib/chat/draft";
import { countNewSince, dayLabel, receiptFor, toRows, type ChatMessage } from "@/lib/chat/messages";
import { closedText, REFERRAL_MESSAGE_PREFIX } from "@/lib/chat/referral-stage";
import { CandidateLinks, ClosedNotice, MessageText, NextStep, ReferralLinkCard, StageSteps } from "./ReferralChatParts";
import { ReferralContextCard } from "@/components/referrals/ReferralContextCard";
import { RevealBanner } from "./RevealBanner";
import { ChatSkeleton } from "./ChatSkeleton";
import { CompanyLogo } from "@/components/qa/QuestionList";

const LONG_PRESS_MS = 450;

function formatAbsoluteTime(ts: string): string {
  return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
}

export function JobChatRoom({ threadId }: { threadId: string }) {
  const { thread, messages, typing, notifyTyping, setNewestVisible, loadError, send, retry, refresh } = useJobChat(threadId);
  const { scrollRef, contentRef, atBottom, leftAtId, onScroll, toBottom } = useStickToBottom(messages);
  const [input, setInput] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [viewportHeight, setViewportHeight] = useState("100dvh");
  const [viewportTop, setViewportTop] = useState("0px");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const router = useRouter();

  const otherAlias = thread?.otherAlias ?? "";
  const referral = thread?.referral ?? null;
  const companyName = referral?.company ?? thread?.company ?? "";
  const roleTitle = referral ? referral.roleTitle : thread?.role;
  const subtitle = [roleTitle, companyName].filter(Boolean).join(" · ");
  const closed = !!referral && closedText(referral.status) !== null;
  const newBelow = countNewSince(messages, leftAtId);

  // Manage visual viewport for native mobile keyboard handling
  useEffect(() => {
    if (typeof window === "undefined" || !window.visualViewport) return;

    const handleViewportChange = () => {
      const vv = window.visualViewport;
      if (!vv) return;
      setViewportHeight(`${vv.height}px`);
      setViewportTop(`${vv.offsetTop}px`);
      window.scrollTo(0, 0);
    };

    window.visualViewport.addEventListener("resize", handleViewportChange);
    window.visualViewport.addEventListener("scroll", handleViewportChange);
    handleViewportChange();

    return () => {
      window.visualViewport!.removeEventListener("resize", handleViewportChange);
      window.visualViewport!.removeEventListener("scroll", handleViewportChange);
    };
  }, []);

  // Lock body scroll while in chat room
  useEffect(() => {
    const originalPadding = document.body.style.paddingBottom;
    const originalBodyOverflow = document.body.style.overflow;
    const originalHtmlOverflow = document.documentElement.style.overflow;
    const originalBodyPosition = document.body.style.position;
    const originalBodyWidth = document.body.style.width;
    const originalBodyHeight = document.body.style.height;
    
    document.body.style.paddingBottom = "0px";
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    document.body.style.position = "fixed";
    document.body.style.width = "100%";
    document.body.style.height = "100%";

    const handleScroll = () => {
      window.scrollTo(0, 0);
    };
    window.addEventListener("scroll", handleScroll);

    return () => {
      document.body.style.paddingBottom = originalPadding;
      document.body.style.overflow = originalBodyOverflow;
      document.documentElement.style.overflow = originalHtmlOverflow;
      document.body.style.position = originalBodyPosition;
      document.body.style.width = originalBodyWidth;
      document.body.style.height = originalBodyHeight;
      window.removeEventListener("scroll", handleScroll);
    };
  }, []);

  // Auto-grow textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "40px";
      const scrollHeight = textareaRef.current.scrollHeight;
      textareaRef.current.style.height = `${Math.min(Math.max(scrollHeight, 40), 120)}px`;
    }
  }, [input]);

  // A message counts as seen only when the newest one is in view, not while reading older ones.
  useEffect(() => {
    setNewestVisible(atBottom);
  }, [atBottom, setNewestVisible]);

  // The draft is read after mount because the server render cannot see it.
  useEffect(() => {
    const timer = setTimeout(() => setInput((prev) => prev || readDraft(threadId)), 0);
    return () => clearTimeout(timer);
  }, [threadId]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 2500);
    return () => clearTimeout(timer);
  }, [notice]);

  function changeInput(text: string) {
    setInput(text);
    saveDraft(threadId, text);
    if (text.trim()) notifyTyping();
  }

  function handleSend(e?: React.FormEvent) {
    if (e) e.preventDefault();
    const text = input.trim();
    if (!text) return;
    setInput("");
    saveDraft(threadId, "");
    send(text);
    toBottom();
  }

  async function handlePasteClipboard() {
    try {
      const clip = await navigator.clipboard.readText();
      if (!clip) return setNotice("Nothing to paste");
      changeInput((input ? `${input} ${clip}` : clip).slice(0, 4000));
      textareaRef.current?.focus();
    } catch {
      setNotice("Paste isn't allowed here. Long-press the message box instead.");
    }
  }

  async function copyMessage(m: ChatMessage) {
    const text = m.body.startsWith(REFERRAL_MESSAGE_PREFIX) ? m.body.slice(REFERRAL_MESSAGE_PREFIX.length) : m.body;
    try {
      await navigator.clipboard.writeText(text);
      setNotice("Copied");
    } catch {
      setNotice("Couldn't copy the message");
    }
  }

  const handleBack = () => {
    if (window.history.length > 1) router.back();
    else router.push("/chats");
  };

  return (
    <div
      className="fixed left-1/2 -translate-x-1/2 w-full max-w-4xl bg-[var(--color-surface)] md:border-x border-[var(--color-border-light)] shadow-md flex flex-col overflow-hidden"
      style={{ height: viewportHeight, top: viewportTop }}
    >
      <div
        className="flex items-center gap-2 border-b border-[var(--color-border-light)] bg-[var(--color-surface)] pl-2 pr-4 py-2.5 shrink-0 z-20"
        style={{ paddingTop: "calc(10px + env(safe-area-inset-top))" }}
      >
        <button
          type="button"
          onClick={handleBack}
          className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full border-none bg-transparent text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)] active:bg-[var(--color-surface-active)]"
          aria-label="Back"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <line x1="19" y1="12" x2="5" y2="12" />
            <polyline points="12 19 5 12 12 5" />
          </svg>
        </button>

        {thread ? (
          <>
            <CompanyLogo company={companyName || null} size={40} />
            <div className="min-w-0 flex-1 pl-1">
              <h1 className="m-0 truncate text-base font-semibold leading-tight text-[var(--color-text)]">
                {otherAlias || "Referral partner"}
              </h1>
              <p aria-live="polite" className={`m-0 mt-0.5 truncate text-xs ${typing ? "font-semibold text-[var(--color-primary)]" : "text-[var(--color-text-secondary)]"}`}>
                {typing ? "typing…" : subtitle}
              </p>
            </div>
          </>
        ) : (
          <div className="flex-1" />
        )}
      </div>

      {referral && <StageSteps status={referral.status} />}
      {thread && !referral && <RevealBanner threadId={threadId} thread={thread} onDone={refresh} />}

      {loadError && (
        <p role="status" className="m-0 shrink-0 bg-[var(--color-surface-secondary)] px-4 py-2 text-center text-xs text-[var(--color-text-secondary)]">
          {loadError}
        </p>
      )}

      <div className="relative flex min-h-0 flex-1 flex-col bg-[var(--color-bg)]">
        <div ref={scrollRef} onScroll={onScroll} data-testid="messages" className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div ref={contentRef} className="flex flex-col px-3 py-3">
            {referral?.context && (
              <div className="mx-auto mb-3 w-full max-w-md">
                <ReferralContextCard context={referral.context} company={companyName} />
              </div>
            )}
            {referral?.links && <CandidateLinks links={referral.links} />}
            {!thread && messages.length === 0 && <ChatSkeleton />}
            {thread && messages.length === 0 && (
              <p className="m-0 py-12 text-center text-sm text-[var(--color-text-secondary)]">No messages yet. Say hello.</p>
            )}

            {toRows(messages).map(({ message: m, newDay, startsGroup }) => (
              <div key={m.id} className={startsGroup ? "mt-3 first:mt-0" : "mt-0.5"}>
                {newDay && (
                  <p className="mx-auto mb-3 mt-1 w-fit rounded-full bg-[var(--color-surface)] px-3 py-1 text-xs font-medium text-[var(--color-text-secondary)]">
                    {dayLabel(m.created_at)}
                  </p>
                )}
                {m.isSystem ? (
                  <p className="mx-auto my-1 max-w-[85%] text-center text-xs text-[var(--color-text-secondary)]">{m.body}</p>
                ) : (
                  <Bubble
                    message={m}
                    startsGroup={startsGroup}
                    receipt={receiptFor(m, thread?.otherLastReadAt ?? null)}
                    link={
                      referral?.link && m.isOwn === (referral.viewer === "giver") && m.body === REFERRAL_MESSAGE_PREFIX + referral.link
                        ? referral.link
                        : null
                    }
                    onCopy={copyMessage}
                    onRetry={retry}
                  />
                )}
              </div>
            ))}
          </div>
        </div>

        {!atBottom && (
          <button
            type="button"
            onClick={toBottom}
            aria-label={newBelow ? undefined : "Go to the newest message"}
            className={`absolute bottom-3 z-10 flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[var(--color-border-light)] text-sm font-semibold shadow-md ${
              newBelow
                ? "left-1/2 -translate-x-1/2 bg-[var(--color-primary)] px-4 text-[var(--color-text-inverse)]"
                : "right-3 w-11 bg-[var(--color-surface)] text-[var(--color-text-secondary)]"
            }`}
          >
            {newBelow > 0 && (newBelow === 1 ? "1 new message" : `${newBelow} new messages`)}
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 5v14M6 13l6 6 6-6" />
            </svg>
          </button>
        )}

        <div role="status" className="pointer-events-none absolute inset-x-4 bottom-4 z-20 flex justify-center">
          {notice && (
            <span className="rounded-full bg-[var(--color-text)] px-4 py-2 text-center text-sm text-[var(--color-text-inverse)] shadow-md">{notice}</span>
          )}
        </div>
      </div>

      {referral && !closed && <NextStep key={referral.status} referral={referral} onDone={refresh} />}
      {closed && <ClosedNotice status={referral.status} />}

      {!closed && (
        <form
          onSubmit={handleSend}
          className="flex shrink-0 items-end gap-2 border-t border-[var(--color-border-light)] bg-[var(--color-surface)] px-2 py-2"
          style={{ paddingBottom: "calc(8px + env(safe-area-inset-bottom, 0px))" }}
        >
          <button
            type="button"
            onClick={handlePasteClipboard}
            aria-label="Paste from clipboard"
            title="Paste from clipboard"
            className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full border-none bg-transparent text-[var(--color-text-secondary)] active:bg-[var(--color-surface-active)]"
          >
            <svg width="22" height="22" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.666 3.888A2.25 2.25 0 0 0 13.5 2.25h-3c-1.03 0-1.9.693-2.166 1.638m7.332 0c.055.194.084.4.084.612v0a.75.75 0 0 1-.75.75H9a.75.75 0 0 1-.75-.75v0c0-.212.03-.418.084-.612m7.332 0c.646.049 1.288.11 1.927.184 1.1.128 1.907 1.077 1.907 2.185V19.5a2.25 2.25 0 0 1-2.25 2.25H6.75A2.25 2.25 0 0 1 4.5 19.5V6.257c0-1.108.806-2.057 1.907-2.185a48.208 48.208 0 0 1 1.927-.184" />
            </svg>
          </button>

          <textarea
            ref={textareaRef}
            value={input}
            onChange={(e) => changeInput(e.target.value)}
            placeholder="Type a message..."
            aria-label="Message"
            maxLength={4000}
            enterKeyHint="send"
            rows={1}
            className="chat-textarea my-0.5 box-border block h-10 max-h-[120px] min-h-[40px] w-full min-w-0 flex-1 resize-none rounded-[20px] border border-[var(--color-border)] bg-[var(--color-surface-secondary)] px-4 py-2 text-base leading-[22px] text-[var(--color-text)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-0"
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                handleSend();
              }
            }}
          />

          <button
            type="submit"
            disabled={!input.trim()}
            // Keeps the keyboard open while sending several messages.
            onPointerDown={(e) => e.preventDefault()}
            aria-label="Send message"
            className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full border-none bg-[var(--color-primary)] text-[var(--color-text-inverse)] transition-transform active:scale-95 disabled:cursor-default disabled:bg-[var(--color-border-light)] disabled:text-[var(--color-text-tertiary)]"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" className="ml-0.5" aria-hidden="true">
              <path d="M3.478 2.404a.75.75 0 0 0-.926.941l2.432 7.905H13.5a.75.75 0 0 1 0 1.5H4.984l-2.432 7.905a.75.75 0 0 0 .926.94 60.519 60.519 0 0 0 18.445-8.986.75.75 0 0 0 0-1.218A60.517 60.517 0 0 0 3.478 2.404Z" />
            </svg>
          </button>
        </form>
      )}
    </div>
  );
}

/** One message. On touch, a long press copies it; with a mouse, the text can be selected. */
function Bubble({
  message: m,
  startsGroup,
  receipt,
  link,
  onCopy,
  onRetry,
}: {
  message: ChatMessage;
  startsGroup: boolean;
  receipt: ReturnType<typeof receiptFor>;
  link: string | null;
  onCopy: (m: ChatMessage) => void;
  onRetry: (m: ChatMessage) => void;
}) {
  const [held, setHeld] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const start = useRef<{ x: number; y: number } | null>(null);

  const cancel = () => {
    clearTimeout(timer.current);
    start.current = null;
    setHeld(false);
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  const corner = m.isOwn ? "rounded-br-md" : "rounded-bl-md";
  return (
    <div className={`flex flex-col ${m.isOwn ? "items-end" : "items-start"}`}>
      <div
        onTouchStart={(e) => {
          if ((e.target as HTMLElement).closest("a, button")) return;
          start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
          timer.current = setTimeout(() => {
            setHeld(true);
            navigator.vibrate?.(10);
          }, LONG_PRESS_MS);
        }}
        onTouchMove={(e) => {
          const from = start.current;
          if (from && Math.hypot(e.touches[0].clientX - from.x, e.touches[0].clientY - from.y) > 10) cancel();
        }}
        onTouchCancel={cancel}
        // Copied on release, because iPhones allow it only as the touch ends.
        onTouchEnd={(e) => {
          if (held) {
            e.preventDefault();
            onCopy(m);
          }
          cancel();
        }}
        onContextMenu={(e) => start.current && e.preventDefault()}
        className={`chat-bubble max-w-[82%] rounded-2xl px-3 py-2 text-[var(--color-text)] transition-[filter] sm:max-w-[70%] ${corner} ${
          startsGroup ? "" : m.isOwn ? "rounded-tr-md" : "rounded-tl-md"
        } ${m.isOwn ? "bg-[var(--chat-sent)]" : "bg-[var(--chat-received)]"} ${held ? "brightness-90" : ""}`}
      >
        {link ? <ReferralLinkCard value={link} /> : <MessageText body={m.body} />}
        <div className="mt-0.5 flex items-center justify-end gap-0.5 text-[11px] leading-none text-[var(--color-text-secondary)]">
          <span>{formatAbsoluteTime(m.created_at)}</span>
          {m.isOwn && receipt !== "failed" && <ReceiptIcon receipt={receipt} />}
        </div>
      </div>
      {receipt === "failed" && (
        <button
          type="button"
          onClick={() => onRetry(m)}
          className="min-h-11 cursor-pointer border-none bg-transparent px-1 text-right text-xs font-semibold text-[var(--color-error)]"
        >
          Not sent. {m.error ?? "Check your connection."} Tap to retry.
        </button>
      )}
    </div>
  );
}

const RECEIPT_LABEL = { sending: "Sending", sent: "Sent", seen: "Seen" } as const;

/** Clock while sending, one tick once saved, two coloured ticks once the other person has seen it. */
function ReceiptIcon({ receipt }: { receipt: "sending" | "sent" | "seen" }) {
  const tick = "m4.5 12.75 6 6 9-13.5";
  return (
    <span role="img" aria-label={RECEIPT_LABEL[receipt]} title={RECEIPT_LABEL[receipt]} className="ml-0.5 flex items-center">
      <svg
        width="15"
        height="12"
        viewBox={receipt === "sending" ? "0 0 24 24" : "0 0 30 24"}
        fill="none"
        stroke={receipt === "seen" ? "var(--color-primary)" : "currentColor"}
        strokeWidth={3}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {receipt === "sending" ? (
          <path d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
        ) : (
          <>
            <path d={tick} />
            {receipt === "seen" && <path d={tick} transform="translate(7 0)" />}
          </>
        )}
      </svg>
    </span>
  );
}
