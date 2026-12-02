/** Small badge: "Verified" for work-email-verified professionals, "Unverified" otherwise. */
export function VerificationBadge({ verified, className = "" }: { verified: boolean; className?: string }) {
  if (verified) {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full bg-[var(--color-primary-subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--color-primary)] ${className}`}
      >
        ✓ Verified
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center rounded-full border border-[var(--color-border)] px-2 py-0.5 text-[11px] font-semibold text-[var(--color-text-secondary)] ${className}`}
    >
      Unverified
    </span>
  );
}
