"use client";

import { useEffect, useState } from "react";

export function DigestRecipientsCard() {
  const [value, setValue] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/digest-recipients")
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled && Array.isArray(d.emails)) setValue(d.emails.join(", "));
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function save() {
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/digest-recipients", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emails: value }),
      });
      const data = await res.json();
      if (res.ok) {
        setValue(data.emails.join(", "));
        setMessage({ type: "ok", text: `Saved. The morning email goes to ${data.emails.length} recipient(s).` });
      } else {
        setMessage({ type: "err", text: data.error || "Could not save." });
      }
    } catch {
      setMessage({ type: "err", text: "Could not save. Check your connection." });
    }
    setSaving(false);
  }

  return (
    <div className="bg-[var(--color-surface)] border border-[var(--color-border-light)] p-5 rounded-2xl shadow-[var(--shadow-sm)]">
      <h2 className="text-base font-bold text-[var(--color-text-primary)]">Daily morning email recipients</h2>
      <p className="text-xs text-[var(--color-text-secondary)] mt-1">
        The ProxNet Daily Pulse (referral funnel, stuck referrals, who can refer and unmet demand) is sent each morning at 8:00 AM IST.
        Enter admin emails separated by commas.
      </p>
      <textarea
        value={value}
        onChange={(e) => setValue(e.target.value)}
        disabled={!loaded || saving}
        rows={3}
        placeholder="name@company.com, other@company.com"
        className="mt-3 w-full rounded-xl border border-[var(--color-border-light)] bg-[var(--color-surface)] p-3 text-sm text-[var(--color-text-primary)]"
      />
      <div className="mt-3 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={save}
          disabled={!loaded || saving}
          className="rounded-xl bg-[var(--color-primary)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {saving ? "Saving..." : "Save recipients"}
        </button>
        {message && (
          <span className={`text-xs ${message.type === "ok" ? "text-emerald-600" : "text-red-600"}`}>{message.text}</span>
        )}
      </div>
    </div>
  );
}
