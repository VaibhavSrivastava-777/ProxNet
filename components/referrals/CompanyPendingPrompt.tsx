"use client";

import { useEffect, useState } from "react";
import { WorkEmailVerification } from "@/components/verification/WorkEmailVerification";

/**
 * A verified work email without a company name. Until the company is named the person has no
 * company: they are missing from Companies and nothing is scraped for them. This stays on every
 * visit to Referrals until the company is saved (the name is locked once set).
 */
export function CompanyPendingPrompt({ onSaved }: { onSaved?: () => void }) {
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/verification/status", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { verified?: boolean; needsCompany?: boolean } | null) => {
        if (!cancelled && j?.verified && j.needsCompany) setPending(true);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  if (!pending) return null;

  return (
    <div className="flex flex-col gap-2" role="region" aria-label="Finish verification">
      <p className="m-0 text-sm font-semibold text-[var(--color-text)]">
        One step left: your email is verified, but your company isn&apos;t set yet. Until it is, you won&apos;t appear
        under Companies and can&apos;t receive or give referrals.
      </p>
      <WorkEmailVerification
        variant="card"
        onDone={() => {
          setPending(false);
          onSaved?.();
        }}
      />
    </div>
  );
}
