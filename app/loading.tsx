"use client";

import { useEffect, useState } from "react";

const FIRST_VISIT_KEY = "proxnet_intro_seen";

/**
 * Loading screen. Shows the ProxNet logo on the very first visit on this device,
 * and the animated loading GIF (public/loading.gif) after that.
 * If the GIF is missing, the logo is shown instead.
 */
export default function Loading() {
  const [firstVisit, setFirstVisit] = useState(false);
  const [gifFailed, setGifFailed] = useState(false);

  useEffect(() => {
    try {
      if (!localStorage.getItem(FIRST_VISIT_KEY)) {
        localStorage.setItem(FIRST_VISIT_KEY, "1");
        setFirstVisit(true);
      }
    } catch {
      // Storage blocked: fall through to the GIF.
    }
  }, []);

  const showLogo = firstVisit || gifFailed;

  return (
    <div className="fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-[var(--color-bg)]/80 backdrop-blur-md">
      {showLogo ? (
        <div className="flex flex-col items-center gap-6">
          <div className="relative bg-[var(--color-surface)] p-4 rounded-2xl shadow-xl border border-[var(--color-border-light)] flex items-center justify-center animate-bounce" style={{ animationDuration: "2.5s" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.png" alt="ProxNet" className="w-16 h-16 object-contain rounded-xl" />
          </div>
          <span className="text-xs font-bold tracking-widest text-[var(--color-primary)] uppercase opacity-80">ProxNet</span>
        </div>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src="/loading.gif"
          alt="Loading ProxNet"
          onError={() => setGifFailed(true)}
          className="w-72 max-w-[80vw] h-auto"
        />
      )}

      <div className="w-28 h-1 mt-6 bg-[var(--color-primary)]/10 rounded-full overflow-hidden">
        <div className="h-full bg-[var(--color-primary)] rounded-full animate-progress" />
      </div>
    </div>
  );
}
