"use client";

import { useEffect, useRef } from "react";

/** Full-screen editor on phones, a dialog on larger screens. Covers the page, so it is clear that editing has started. */
export function EditorSheet({
  title,
  onClose,
  closeLabel = "Cancel",
  action,
  children,
}: {
  title: string;
  onClose: () => void;
  closeLabel?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  const closeRef = useRef(onClose);
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", onKey);
      before?.focus?.();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-[2010] flex justify-center bg-black/40 sm:items-center sm:p-4">
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex h-[100dvh] w-full flex-col bg-[var(--color-bg,var(--color-surface))] outline-none sm:h-auto sm:max-h-[calc(100dvh-2rem)] sm:max-w-lg sm:overflow-hidden sm:rounded-2xl sm:shadow-xl"
      >
        <header className="grid shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-2 border-b border-[var(--color-border-light)] bg-[var(--color-surface)] px-4 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 cursor-pointer justify-self-start border-none bg-transparent p-0 text-sm font-semibold text-[var(--color-text-secondary)]"
          >
            {closeLabel}
          </button>
          <h2 className="m-0 text-base font-semibold">{title}</h2>
          <div className="justify-self-end">{action}</div>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-5">{children}</div>
      </div>
    </div>
  );
}
