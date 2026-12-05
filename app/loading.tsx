"use client";

import { useEffect, useState } from "react";

// Module-level flag: true once the app has rendered on this page load.
// The server always renders the first-load (logo) state, so hydration matches.
let appBooted = false;

/**
 * Shown while a route segment is loading.
 * - First app load: the ProxNet logo overlay (unchanged).
 * - Later route changes (tab clicks): a thin, non-blocking top progress bar
 *   with a content skeleton, so the screen does not flash the logo on every tab.
 */
export default function Loading() {
  const [firstLoad] = useState(() => !appBooted);

  useEffect(() => {
    appBooted = true;
  }, []);

  if (firstLoad) {
    return (
      <div className="fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-[var(--color-bg)]/80 backdrop-blur-md transition-all duration-300">
        <div className="flex flex-col items-center gap-6">
          <div className="relative">
            {/* Pulsing ring around the logo */}
            <div className="absolute -inset-2 rounded-3xl bg-[var(--color-primary)]/10 animate-pulse" style={{ animationDuration: "1.5s" }} />

            {/* Logo container */}
            <div className="relative bg-[var(--color-surface)] p-4 rounded-2xl shadow-xl border border-[var(--color-border-light)] flex items-center justify-center animate-bounce" style={{ animationDuration: "2.5s" }}>
              <img
                src="/logo.png"
                alt="ProxNet"
                className="w-16 h-16 object-contain rounded-xl"
              />
            </div>
          </div>

          {/* Loading Spinner and Text */}
          <div className="flex flex-col items-center gap-3">
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[var(--color-primary)] animate-bounce" style={{ animationDelay: "0ms" }} />
              <span className="w-2 h-2 rounded-full bg-[var(--color-primary)] animate-bounce" style={{ animationDelay: "150ms" }} />
              <span className="w-2 h-2 rounded-full bg-[var(--color-primary)] animate-bounce" style={{ animationDelay: "300ms" }} />
            </div>
            <div className="flex flex-col items-center gap-1">
              <span className="text-xs font-bold tracking-widest text-[var(--color-primary)] uppercase opacity-80">
                ProxNet
              </span>
              <span className="text-[10px] tracking-wide text-[var(--color-text-secondary)] font-semibold uppercase opacity-75 animate-tagline">
                Connect Anonymously
              </span>
            </div>

            {/* Loading progress bar */}
            <div className="w-28 h-1 bg-[var(--color-primary)]/10 rounded-full overflow-hidden mt-2">
              <div className="h-full bg-[var(--color-primary)] rounded-full animate-progress" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      {/* Thin top bar: does not block the screen */}
      <div
        role="status"
        aria-label="Loading"
        className="fixed top-0 left-0 right-0 z-[1001] h-0.5 overflow-hidden bg-[var(--color-primary)]/10 pointer-events-none"
      >
        <div
          className="h-full w-2/5 bg-[var(--color-primary)]"
          style={{ animation: "indeterminate 1.1s ease-in-out infinite" }}
        />
      </div>

      {/* Content skeleton in the page area */}
      <main className="main-content" aria-hidden="true">
        <div className="mx-auto max-w-2xl px-4 pb-24 pt-6 space-y-4">
          <div className="h-8 w-40 rounded-lg bg-[var(--color-border-light)] animate-pulse" />
          <div className="h-28 w-full rounded-2xl bg-[var(--color-border-light)] animate-pulse" />
          <div className="h-28 w-full rounded-2xl bg-[var(--color-border-light)] animate-pulse" />
          <div className="h-20 w-full rounded-2xl bg-[var(--color-border-light)] animate-pulse" />
        </div>
      </main>
    </>
  );
}
