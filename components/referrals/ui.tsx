"use client";

import { useState } from "react";

/** Round letter avatar, or the person's photo when there is one. */
export function Avatar({ name, photo, size = 44 }: { name: string; photo?: string | null; size?: number }) {
  const [failed, setFailed] = useState(false);
  const style = { width: size, height: size };
  if (photo && !failed) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={photo} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} style={style} className="shrink-0 rounded-full object-cover" />;
  }
  return (
    <span
      aria-hidden="true"
      style={style}
      className="flex shrink-0 items-center justify-center rounded-full bg-[var(--color-lilac-subtle)] text-sm font-bold text-[var(--color-primary)]"
    >
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}

/** Square company mark: the first letter on a soft tile. Logos are skipped on purpose (they crop badly). */
export function CompanyTile({ name, size = 44 }: { name: string; size?: number }) {
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size }}
      className="flex shrink-0 items-center justify-center rounded-xl bg-[var(--color-surface-hover)] text-base font-bold text-[var(--color-text)]"
    >
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}

export function Tick({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-label="Verified" role="img" className={`shrink-0 text-[var(--color-primary)] ${className}`}>
      <circle cx="12" cy="12" r="11" fill="currentColor" />
      <path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Small tinted strip at the foot of a card (Hopr style): one line of context. */
export function FooterChip({ children, tone = "info" }: { children: React.ReactNode; tone?: "info" | "good" | "muted" }) {
  const toneClass =
    tone === "good"
      ? "bg-[var(--color-success-bg)] text-[var(--color-success)]"
      : tone === "muted"
        ? "bg-[var(--color-surface-hover)] text-[var(--color-text-secondary)]"
        : "bg-[var(--color-lilac-subtle)] text-[var(--color-text)]";
  return <div className={`rounded-xl px-3 py-2 text-xs font-medium ${toneClass}`}>{children}</div>;
}

export function PillButton({
  children,
  onClick,
  disabled,
  variant = "solid",
  className = "",
  submit,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  variant?: "solid" | "outline";
  submit?: boolean;
  className?: string;
}) {
  return (
    <button
      type={submit ? "submit" : "button"}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-full px-5 text-sm font-semibold transition-transform active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 ${
        variant === "solid"
          ? "border-none bg-[var(--color-primary)] text-[var(--color-text-inverse)]"
          : "border border-[var(--color-primary)] bg-transparent text-[var(--color-primary)]"
      } ${className}`}
    >
      {children}
    </button>
  );
}

/** Soft promo band at the top of a screen (Hopr style). */
export function Band({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl bg-[var(--color-lilac-subtle)] p-4">
      <div className="min-w-0">
        <p className="m-0 text-sm font-semibold">{title}</p>
        {children && <p className="m-0 mt-0.5 text-xs text-[var(--color-text-secondary)]">{children}</p>}
      </div>
      {action}
    </div>
  );
}

export function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`min-h-[36px] cursor-pointer whitespace-nowrap rounded-full border px-3.5 text-sm font-medium ${
        active
          ? "border-[var(--color-text)] bg-[var(--color-text)] text-[var(--color-bg)]"
          : "border-[var(--color-border)] bg-transparent text-[var(--color-text-secondary)]"
      }`}
    >
      {children}
    </button>
  );
}
