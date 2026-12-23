"use client";

import { useEffect, useState } from "react";
import { WorkEmailVerification } from "@/components/verification/WorkEmailVerification";

export type Prefs = {
  employment_status: "employed" | "between_jobs" | null;
  last_employer: string | null;
  last_employer_ended_on: string | null;
  current_role_started_on: string | null;
  target_roles: string[] | null;
  notice_period: "immediate" | "15" | "30" | "60" | "90" | null;
  actively_looking_until: string | null;
  former_employee_verified_at: string | null;
  show_name_to_verified: boolean;
};

const NOTICE_LABEL: Record<string, string> = {
  immediate: "Immediate joiner",
  "15": "15 days",
  "30": "30 days",
  "60": "60 days",
  "90": "90 days",
};

/**
 * Optional details for seekers (UX review section 5 and section 11): where you are right now,
 * target roles, notice period, and the opt-in "Actively looking" tag.
 */
export function SeekerDetails({
  showVerification = true,
  onSaved,
}: {
  showVerification?: boolean;
  onSaved?: (p: Prefs) => void;
}) {
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [failed, setFailed] = useState(false);
  const [status, setStatus] = useState<"employed" | "between_jobs" | null>(null);
  const [lastEmployer, setLastEmployer] = useState("");
  const [endedOn, setEndedOn] = useState("");
  const [startedOn, setStartedOn] = useState("");
  const [roles, setRoles] = useState("");
  const [notice, setNotice] = useState("");
  const [looking, setLooking] = useState(false);
  const [showName, setShowName] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [codeEmail, setCodeEmail] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState("");

  const load = (p: Prefs) => {
    setPrefs(p);
    setStatus(p.employment_status);
    setLastEmployer(p.last_employer ?? "");
    setEndedOn(p.last_employer_ended_on ?? "");
    setStartedOn(p.current_role_started_on ?? "");
    setRoles((p.target_roles ?? []).join(", "));
    setNotice(p.notice_period ?? "");
    setLooking(!!p.actively_looking_until && Date.parse(p.actively_looking_until) > Date.now());
    setShowName(!!p.show_name_to_verified);
  };

  useEffect(() => {
    let cancelled = false;
    fetch("/api/referrals/preferences", { cache: "no-store" })
      .then((r) => r.json())
      .then((j: { preferences: Prefs | null }) => {
        if (cancelled) return;
        if (j.preferences) load(j.preferences);
        else setFailed(true);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, []);

  const post = async (body: unknown, url = "/api/referrals/preferences") => {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    return { ok: res.ok, json };
  };

  const save = async () => {
    setBusy(true);
    setMessage(null);
    const targetRoles = roles.split(",").map((r) => r.trim()).filter(Boolean).slice(0, 3);
    const { ok, json } = await post({
      employmentStatus: status,
      lastEmployer: status === "between_jobs" ? lastEmployer : undefined,
      lastEmployerEndedOn: status === "between_jobs" ? endedOn || null : undefined,
      currentRoleStartedOn: status === "employed" ? startedOn || null : undefined,
      targetRoles,
      noticePeriod: notice || null,
      activelyLooking: looking,
      showNameToVerified: status === "between_jobs" ? showName : undefined,
    });
    setBusy(false);
    if (!ok) return setMessage({ kind: "err", text: json.error || "Could not save your details." });
    if (json.preferences) {
      load(json.preferences);
      onSaved?.(json.preferences);
    }
    setMessage({ kind: "ok", text: "Saved." });
  };

  const sendFormerCode = async () => {
    setBusy(true);
    setMessage(null);
    const { ok, json } = await post({ email: codeEmail }, "/api/verification/former-employee/request");
    setBusy(false);
    if (!ok) return setMessage({ kind: "err", text: json.error || "Could not send the code." });
    setCodeSent(true);
    setMessage({ kind: "ok", text: `We sent a code to ${codeEmail}. It expires in ${json.expiresInMinutes} minutes.` });
  };

  const confirmFormerCode = async () => {
    setBusy(true);
    setMessage(null);
    const { ok, json } = await post({ code }, "/api/verification/former-employee/confirm");
    setBusy(false);
    if (!ok) return setMessage({ kind: "err", text: json.error || "Verification failed." });
    setCodeSent(false);
    setCode("");
    setCodeEmail("");
    setPrefs((p) => (p ? { ...p, former_employee_verified_at: new Date().toISOString() } : p));
    setMessage({ kind: "ok", text: "Verified as a former employee." });
  };

  if (!prefs) {
    return (
      <p role="status" className="m-0 text-sm text-[var(--color-text-secondary)]">
        {failed ? "Could not load your details. Close this and try again." : "Loading…"}
      </p>
    );
  }

  const fieldClass = "input w-full";
  const labelClass = "text-sm font-semibold";

  return (
    <section id="referral-details" className="flex flex-col gap-4" aria-label="Your job search">
      <p className="m-0 text-sm text-[var(--color-text-secondary)]">Optional. These help professionals decide who to refer.</p>

      <fieldset className="flex flex-col gap-2 border-0 p-0 m-0">
        <legend className={labelClass}>Where are you right now?</legend>
        {(["employed", "between_jobs"] as const).map((v) => (
          <label key={v} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
            <input type="radio" name="employment" checked={status === v} onChange={() => setStatus(v)} />
            {v === "employed" ? "Currently employed" : "Between jobs"}
          </label>
        ))}
      </fieldset>

      {status === "employed" && (
        <>
          {showVerification && <WorkEmailVerification variant="card" />}
          <label className="flex flex-col gap-1">
            <span className={labelClass}>Started your current role</span>
            <input type="date" className={fieldClass} value={startedOn} onChange={(e) => setStartedOn(e.target.value)} />
          </label>
        </>
      )}

      {status === "between_jobs" && (
        <div className="flex flex-col gap-3">
          <p className="m-0 text-sm text-[var(--color-text-secondary)]">
            No work email is needed. Add your last employer so former colleagues can vouch for you.
          </p>
          <label className="flex flex-col gap-1">
            <span className={labelClass}>Last employer</span>
            <input className={fieldClass} value={lastEmployer} onChange={(e) => setLastEmployer(e.target.value)} maxLength={80} placeholder="e.g. Dell Technologies" />
          </label>
          <label className="flex flex-col gap-1">
            <span className={labelClass}>Last day there</span>
            <input type="date" className={fieldClass} value={endedOn} onChange={(e) => setEndedOn(e.target.value)} />
          </label>

          {prefs.former_employee_verified_at ? (
            <p className="m-0 text-sm font-semibold text-[var(--color-success,#1ea64a)]">Verified former employee</p>
          ) : !codeSent ? (
            <div className="flex flex-col gap-2 sm:flex-row">
              <input type="email" className={`${fieldClass} flex-1`} value={codeEmail} onChange={(e) => setCodeEmail(e.target.value)} placeholder="Old work email (optional)" aria-label="Old work email" />
              <button type="button" disabled={busy || !codeEmail.trim() || !lastEmployer.trim()} onClick={sendFormerCode} className="btn btn-secondary btn-sm">
                Verify former employee
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-2 sm:flex-row">
              <input inputMode="numeric" maxLength={6} className={`${fieldClass} flex-1 tracking-widest`} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} placeholder="6-digit code" aria-label="Verification code" />
              <button type="button" disabled={busy || code.length !== 6} onClick={confirmFormerCode} className="btn btn-primary btn-sm">Confirm</button>
            </div>
          )}
        </div>
      )}

      <label className="flex flex-col gap-1">
        <span className={labelClass}>Target roles (up to 3)</span>
        <input className={fieldClass} value={roles} onChange={(e) => setRoles(e.target.value)} placeholder="e.g. Java Developer, Backend Engineer" aria-describedby="roles-help" />
        <span id="roles-help" className="text-xs text-[var(--color-text-tertiary)]">Separate with commas.</span>
      </label>

      <label className="flex flex-col gap-1">
        <span className={labelClass}>Notice period</span>
        <select className={fieldClass} value={notice} onChange={(e) => setNotice(e.target.value)}>
          <option value="">Not set</option>
          {Object.entries(NOTICE_LABEL).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </label>

      {status === "between_jobs" && (
        <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm">
          <input type="checkbox" className="mt-1" checked={showName} onChange={(e) => setShowName(e.target.checked)} />
          <span>
            <span className="font-semibold">Show my name to verified professionals</span>
            <span className="block text-[var(--color-text-secondary)]">
              Verified professionals who receive an offer from you will see your name before they accept. Off by default.
            </span>
          </span>
        </label>
      )}

      <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm">
        <input type="checkbox" className="mt-1" checked={looking} onChange={(e) => setLooking(e.target.checked)} />
        <span>
          <span className="font-semibold">Actively looking</span>
          <span className="block text-[var(--color-text-secondary)]">
            Shows a tag on your card for 30 days. Hidden from your current employer. Off by default.
          </span>
        </span>
      </label>

      {message && (
        <p role="status" className={`m-0 text-sm ${message.kind === "ok" ? "text-[var(--color-primary)]" : "text-red-600 dark:text-red-400"}`}>
          {message.text}
        </p>
      )}
      <div className="flex justify-end">
        <button type="button" onClick={save} disabled={busy} className="btn btn-primary btn-sm">
          {busy ? "Saving…" : "Save details"}
        </button>
      </div>
    </section>
  );
}
