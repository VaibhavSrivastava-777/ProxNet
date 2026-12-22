"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createBrowserClient } from "@/lib/supabase/client";
import { playNotificationSound } from "@/lib/sound";
import type { ChatReferral } from "./referral-stage";
import { lastIncoming, mergeMessages, restoreCached, type ChatMessage } from "./messages";

/** Safety net when the live signal does not arrive. Runs only while the chat is on screen. */
const REFRESH_MS = 5000;
/** How often "typing" is sent, and how long it shows after the last one. */
const TYPING_SEND_MS = 2000;
const TYPING_SHOW_MS = 4000;

export type ThreadInfo = {
  status: string;
  /** Set when the chat belongs to a referral, which is every chat started from the Referrals screen. */
  referral: ChatReferral | null;
  role: string;
  company: string;
  otherAlias: string;
  otherLastReadAt: string | null;
  myRevealAgreed: boolean;
  otherContact: string | null;
  topic: string;
};

function readCache(key: string): { messages: ChatMessage[]; thread: ThreadInfo | null } {
  try {
    const cached = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (Array.isArray(cached?.messages)) return { messages: restoreCached(cached.messages), thread: cached.thread ?? null };
  } catch {}
  return { messages: [], thread: null };
}

/**
 * Messages, delivery state and live updates for one referral chat.
 * Nothing counts as read unless the newest message is on screen (`newestVisible`).
 */
export function useJobChat(threadId: string) {
  const cacheKey = `job_chat_v3_${threadId}`;
  const [thread, setThread] = useState<ThreadInfo | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [typing, setTyping] = useState(false);
  const [newestVisible, setNewestVisible] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const typingSentAt = useRef(0);
  const sendTyping = useRef<(() => void) | null>(null);
  const loading = useRef(false);
  const again = useRef(false);
  const lastPayload = useRef("");
  const lastHeard = useRef<string | null | undefined>(undefined);
  const lastReadSent = useRef<string | null>(null);

  /** Loads the thread. Calls made while one is running collapse into a single follow-up load. */
  const refresh = useCallback(async () => {
    if (loading.current) {
      again.current = true;
      return;
    }
    loading.current = true;
    try {
      do {
        again.current = false;
        try {
          const res = await fetch(`/api/jobs/chat/${threadId}`, {
            cache: "no-store",
            signal: AbortSignal.timeout(15000),
          });
          if (!res.ok) {
            const denied = res.status === 401 || res.status === 403;
            setLoadError(denied ? "You don't have access to this chat." : "Couldn't load this chat. Trying again…");
            continue;
          }
          const text = await res.text();
          setLoadError(null);
          if (text === lastPayload.current) continue;
          lastPayload.current = text;

          const { messages: list, ...info } = JSON.parse(text) as ThreadInfo & { messages: ChatMessage[] };
          setThread(info);
          setMessages((prev) => mergeMessages(list, prev));

          const newest = lastIncoming(list)?.id ?? null;
          if (lastHeard.current !== undefined && newest && newest !== lastHeard.current) {
            try {
              playNotificationSound("message");
            } catch {}
          }
          if (newest !== lastHeard.current) setTyping(false);
          lastHeard.current = newest;
        } catch {
          setLoadError("You're offline or the connection is slow. Trying again…");
        }
      } while (again.current);
    } finally {
      loading.current = false;
    }
  }, [threadId]);

  // Refresh on open, on a timer, when the app comes back to the front, and when a push arrives.
  useEffect(() => {
    const visibleRefresh = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const onActivity = (e: Event) => {
      if ((e as CustomEvent<{ url?: string }>).detail?.url?.startsWith(`/jobs/chat/${threadId}`)) void refresh();
    };
    // The cached copy shows first. It is read after mount because the server render cannot see it.
    const first = setTimeout(() => {
      const cached = readCache(cacheKey);
      setMessages((prev) => (prev.length > 0 ? prev : cached.messages));
      setThread((prev) => prev ?? cached.thread);
      void refresh();
    }, 0);
    const timer = setInterval(visibleRefresh, REFRESH_MS);
    document.addEventListener("visibilitychange", visibleRefresh);
    window.addEventListener("focus", visibleRefresh);
    window.addEventListener("online", visibleRefresh);
    window.addEventListener("proxnet:chat-activity", onActivity);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", visibleRefresh);
      window.removeEventListener("focus", visibleRefresh);
      window.removeEventListener("online", visibleRefresh);
      window.removeEventListener("proxnet:chat-activity", onActivity);
    };
  }, [refresh, threadId, cacheKey]);

  // Live signal. It carries no content: the message itself is loaded through the API.
  const topic = thread?.topic;
  const side = thread?.referral?.viewer ?? null;
  useEffect(() => {
    if (!topic) return;
    let hide: ReturnType<typeof setTimeout> | undefined;
    const supabase = createBrowserClient();
    const channel = supabase
      .channel(topic)
      .on("broadcast", { event: "changed" }, () => void refresh())
      .on("broadcast", { event: "typing" }, ({ payload }) => {
        // The same person may have the chat open on another device.
        if (!side || !payload?.side || payload.side === side) return;
        setTyping(true);
        clearTimeout(hide);
        hide = setTimeout(() => setTyping(false), TYPING_SHOW_MS);
      })
      .subscribe((status) => {
        const live = status === "SUBSCRIBED";
        sendTyping.current =
          live && side ? () => void channel.send({ type: "broadcast", event: "typing", payload: { side } }) : null;
        // Covers anything sent while the connection was being made.
        if (live) void refresh();
      });
    return () => {
      clearTimeout(hide);
      sendTyping.current = null;
      void supabase.removeChannel(channel);
    };
  }, [topic, side, refresh]);

  const notifyTyping = useCallback(() => {
    if (Date.now() - typingSentAt.current < TYPING_SEND_MS) return;
    typingSentAt.current = Date.now();
    sendTyping.current?.();
  }, []);

  // Tell the other person their message was seen, only while this chat is really on screen.
  const newestIncomingId = thread ? (lastIncoming(messages)?.id ?? null) : null;
  useEffect(() => {
    if (!newestIncomingId || !newestVisible) return;
    const markRead = async () => {
      if (document.visibilityState !== "visible" || lastReadSent.current === newestIncomingId) return;
      lastReadSent.current = newestIncomingId;
      try {
        const res = await fetch(`/api/jobs/chat/${threadId}/read`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ messageId: newestIncomingId }),
        });
        if (!res.ok) throw new Error(String(res.status));
        window.dispatchEvent(new Event("proxnet:chat-read"));
        // Clear this chat's notifications from the phone's tray.
        const worker = await navigator.serviceWorker?.getRegistration();
        for (const n of (await worker?.getNotifications({ tag: `chat-${threadId}` })) ?? []) n.close();
      } catch {
        lastReadSent.current = null; // the next tick tries again
      }
    };
    void markRead();
    const timer = setInterval(markRead, REFRESH_MS);
    document.addEventListener("visibilitychange", markRead);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", markRead);
    };
  }, [newestIncomingId, newestVisible, threadId]);

  useEffect(() => {
    if (messages.length === 0) return;
    try {
      sessionStorage.setItem(cacheKey, JSON.stringify({ messages, thread }));
    } catch {}
  }, [messages, thread, cacheKey]);

  const deliver = useCallback(
    async (id: string, body: string) => {
      const patch = (change: Partial<ChatMessage>) =>
        setMessages((prev) => prev.map((m) => (m.id === id && m.local ? { ...m, ...change } : m)));
      try {
        const res = await fetch("/api/jobs/chat/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id, threadId, body }),
          signal: AbortSignal.timeout(20000),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          patch({ local: "failed", error: data.error });
          return;
        }
        patch({ local: "sent", error: undefined, created_at: data.message.created_at });
        void refresh();
      } catch {
        patch({ local: "failed", error: undefined });
      }
    },
    [threadId, refresh]
  );

  const send = useCallback(
    (body: string) => {
      const id = crypto.randomUUID();
      setMessages((prev) => [
        ...prev,
        { id, body, created_at: new Date().toISOString(), isOwn: true, local: "sending" },
      ]);
      void deliver(id, body);
    },
    [deliver]
  );

  const retry = useCallback(
    (m: ChatMessage) => {
      setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, local: "sending", error: undefined } : x)));
      void deliver(m.id, m.body);
    },
    [deliver]
  );

  return { thread, messages, typing, notifyTyping, setNewestVisible, loadError, send, retry, refresh };
}
