"use client";
/* eslint-disable @next/next/no-img-element */

/** Company logo from the stored logo or the verified company domain; initials when neither exists. */
export function CompanyLogo({ name, logoUrl, size = "md" }: { name: string; logoUrl: string | null; size?: "md" | "sm" }) {
  const box = size === "sm" ? "h-9 w-9 text-sm" : "h-12 w-12 text-lg";
  if (logoUrl) {
    return (
      <img
        src={logoUrl}
        alt={`${name} logo`}
        referrerPolicy="no-referrer"
        className={`${box.split(" ").slice(0, 2).join(" ")} rounded-lg object-contain bg-white`}
      />
    );
  }
  return (
    <span
      className={`flex ${box} shrink-0 items-center justify-center rounded-lg bg-[var(--color-primary-subtle)] font-bold text-[var(--color-primary)]`}
      aria-hidden="true"
    >
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}
