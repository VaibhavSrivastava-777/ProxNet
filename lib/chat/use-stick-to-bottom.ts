"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ChatMessage } from "./messages";

const NEAR_PX = 80;

/**
 * Keeps the newest message in view while the reader is at the bottom, and leaves them alone once they
 * scroll up. Also holds the bottom when the keyboard opens or the panel above the message box changes.
 */
export function useStickToBottom(messages: ChatMessage[]) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const [atBottom, setAtBottom] = useState(true);
  const [leftAtId, setLeftAtId] = useState<string | null>(null);

  const last = messages[messages.length - 1];
  const lastId = last?.id ?? null;
  const justSent = last?.local === "sending";

  const toBottom = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    stick.current = true;
    setAtBottom(true);
    setLeftAtId(null);
  }, []);

  const onScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_PX;
    if (near === stick.current) return;
    stick.current = near;
    setAtBottom(near);
    setLeftAtId(near ? null : lastId);
  }, [lastId]);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || !lastId || !(stick.current || justSent)) return;
    el.scrollTop = el.scrollHeight;
  }, [lastId, justSent]);

  useEffect(() => {
    const el = scrollRef.current;
    const content = contentRef.current;
    if (!el || !content) return;
    const observer = new ResizeObserver(() => {
      if (stick.current) el.scrollTop = el.scrollHeight;
    });
    observer.observe(el);
    observer.observe(content);
    return () => {
      observer.disconnect();
      // Next keeps the page in memory after leaving it. Reopening should start at the newest message.
      stick.current = true;
      setAtBottom(true);
      setLeftAtId(null);
    };
  }, []);

  return { scrollRef, contentRef, atBottom, leftAtId, onScroll, toBottom };
}
