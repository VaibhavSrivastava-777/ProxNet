"use client";

import { isWorkEmailFresh } from "@/lib/work-email-freshness";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { User } from "@/lib/types";
import { WorkEmailVerification } from "@/components/verification/WorkEmailVerification";
import { SeekerDetails } from "@/components/referrals/SeekerDetails";
import { LocationAutocomplete } from "@/components/map/LocationAutocomplete";
import { signOutAction } from "@/app/actions";
import { cardSkills, cardSummary } from "@/lib/referrals-card";

type Notice = { kind: "ok" | "err"; text: string } | null;

/**
 * Profile: a simple summary by default (photo, name, company, two stat cards).
 * "Edit" reveals the full editing tools: details, work verification and locations.
 */
export function ProfileView({
  initialUser,
  startEditing = false,
  focus,
}: {
  initialUser: User;
  startEditing?: boolean;
  focus?: string;
}) {
  const router = useRouter();
  const [user, setUser] = useState<User>(initialUser);
  const [editing, setEditing] = useState(startEditing);
  const [fullName, setFullName] = useState(initialUser.full_name ?? "");
  const [jobTitle, setJobTitle] = useState(initialUser.job_title ?? "");
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  const [referralsMade, setReferralsMade] = useState<number | null>(null);
  const [officeQuery, setOfficeQuery] = useState(initialUser.office_name ?? "");
  const fileRef = useRef<HTMLInputElement>(null);
  const resumeRef = useRef<HTMLInputElement>(null);
  const [uploadingResume, setUploadingResume] = useState(false);

  const verified = isWorkEmailFresh(user.work_email_verified_at);
  const hasCompany = !!user.company?.trim();
  const initial = (user.full_name || "?").charAt(0).toUpperCase();
  // Derived from the user object, so a failed save leaves the switch where it was.
  const openToReferrals = user.open_to_referrals === true;
  // Matching needs text: a resume or an About section (PRD v2, option 1).
  const canOpenToReferrals = !!user.resume_url || !!user.resume_text?.trim() || !!user.about?.trim();

  useEffect(() => {
    if (!startEditing || !focus) return;
    const t = setTimeout(() => document.getElementById(focus)?.scrollIntoView({ behavior: "smooth", block: "start" }), 300);
    return () => clearTimeout(t);
  }, [startEditing, focus]);

  useEffect(() => {
    fetch("/api/profile/stats", { cache: "no-store" })
      .then((r) => r.json() as Promise<{ referralsMade?: unknown }>)
      .then((j) => setReferralsMade(typeof j.referralsMade === "number" ? j.referralsMade : null))
      .catch(() => setReferralsMade(null));
  }, []);

  /** Saves changes to /api/profile and merges the result into local state. */
  const save = async (body: Record<string, unknown>, success?: string): Promise<boolean> => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Could not save. Please try again.");
      setUser((u) => ({ ...u, ...body, ...(json && typeof json === "object" ? json : {}) }) as User);
      if (success) setNotice({ kind: "ok", text: success });
      return true;
    } catch (err: unknown) {
      setNotice({ kind: "err", text: (err instanceof Error && err.message) || "Could not save. Please try again." });
      return false;
    } finally {
      setBusy(false);
    }
  };

  // First visit: if no home location yet, use the device location once (optional, skipped on denial).
  useEffect(() => {
    if (user.home_lat != null || typeof navigator === "undefined" || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        void save({ home_lat: pos.coords.latitude, home_lng: pos.coords.longitude }, "Home location set from your current position.");
      },
      () => {
        // Denied or unavailable: the home location stays optional.
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 }
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const uploadPhoto = async (file: File) => {
    setBusy(true);
    setNotice(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/profile/upload-photo", { method: "POST", body: formData });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Could not upload the photo.");
      }
      const json = await res.json().catch(() => ({}));
      const url = json.url || json.profile_photo_url || json.publicUrl;
      if (url) setUser((u) => ({ ...u, profile_photo_url: url }));
      setNotice({ kind: "ok", text: "Photo updated." });
    } catch (err: unknown) {
      setNotice({ kind: "err", text: (err instanceof Error && err.message) || "Could not upload the photo." });
    } finally {
      setBusy(false);
    }
  };

  const useCurrentLocation = () => {
    if (!navigator.geolocation) {
      setNotice({ kind: "err", text: "Location is not available in this browser." });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => save({ home_lat: pos.coords.latitude, home_lng: pos.coords.longitude }, "Home location updated."),
      () => setNotice({ kind: "err", text: "Location permission was not granted." }),
      { enableHighAccuracy: false, timeout: 10000 }
    );
  };

  const uploadResume = async (file: File) => {
    if (file.size > 10 * 1024 * 1024) {
      setNotice({ kind: "err", text: "Resume must be under 10MB." });
      return;
    }
    setUploadingResume(true);
    setNotice(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/profile/parse-resume", { method: "POST", body: formData });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.resume_url) throw new Error(json.error || "Could not read that resume.");
      await save({ resume_url: json.resume_url, resume_text: json.resume_text }, "Resume uploaded.");
    } catch (err: unknown) {
      setNotice({ kind: "err", text: (err instanceof Error && err.message) || "Could not upload the resume." });
    } finally {
      setUploadingResume(false);
    }
  };

  const deleteResume = async () => {
    if (!window.confirm("Delete your resume? This removes the file, the extracted text and your resume-based match profile.")) {
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/profile/resume", { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Could not delete the resume.");
      setUser((u) => ({ ...u, resume_url: null, resume_text: null }) as User);
      setNotice({ kind: "ok", text: "Resume deleted." });
    } catch (err: unknown) {
      setNotice({ kind: "err", text: (err instanceof Error && err.message) || "Could not delete the resume." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-6">
      {/* Top bar */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => router.back()}
            aria-label="Go back"
            className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--color-text)] hover:bg-[var(--color-surface-secondary)]"
          >
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 18l-6-6 6-6" />
            </svg>
          </button>
          <h1 className="text-h3 m-0">Profile</h1>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditing((v) => !v);
            setNotice(null);
          }}
          className="btn btn-secondary btn-sm"
          aria-expanded={editing}
        >
          {editing ? "Done" : "Edit"}
        </button>
      </div>

      {/* Hero */}
      <section className="flex flex-col items-center gap-3 text-center">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={busy}
          aria-label="Change profile photo"
          className="relative shrink-0 rounded-2xl"
        >
          {user.profile_photo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={user.profile_photo_url}
              alt=""
              referrerPolicy="no-referrer"
              className="h-40 w-40 rounded-2xl border border-[var(--color-border)] object-cover shadow-sm"
            />
          ) : (
            <span className="flex h-40 w-40 items-center justify-center rounded-2xl border border-[var(--color-border)] bg-[var(--color-primary-subtle)] text-5xl font-bold text-[var(--color-primary)]">
              {initial}
            </span>
          )}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) uploadPhoto(f);
            e.target.value = "";
          }}
        />

        <div className="flex flex-col items-center gap-1">
          <div className="text-xl font-bold leading-tight">{user.full_name || "Your name"}</div>
          <div className="text-sm text-[var(--color-text-secondary)]">
            {user.job_title || "Add your designation"}
          </div>
          <div className="flex items-center justify-center gap-1.5 text-sm font-semibold">
            {user.employment_status === "between_jobs" && user.last_employer?.trim() ? (
              <span>Ex-{user.last_employer.trim()}</span>
            ) : verified && hasCompany ? (
              <>
                <span>{user.company}</span>
                <span
                  className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[var(--color-success,#1ea64a)] text-white"
                  title="Verified work email"
                >
                  <CheckIcon />
                </span>
              </>
            ) : (
              <span className="text-xs font-normal text-[var(--color-text-tertiary)]">
                Company unlocks after work-email verification
              </span>
            )}
          </div>
        </div>
      </section>

      {notice && (
        <div role="status" className={`alert ${notice.kind === "ok" ? "alert-info" : "alert-error"}`}>
          {notice.text}
        </div>
      )}

      {/* Stat cards */}
      <section className="grid grid-cols-2 gap-3">
        <div className="card flex flex-col gap-2 p-4">
          <span className="text-sm text-[var(--color-text-secondary)]">Referrals made</span>
          <span className="text-xl font-bold">{referralsMade === null ? "—" : referralsMade}</span>
        </div>
        <div className="card flex flex-col gap-2 p-4">
          <span className="text-sm text-[var(--color-text-secondary)]">On ProxNet for</span>
          <span className="text-xl font-bold">{formatMemberFor(user.created_at)}</span>
        </div>
      </section>

      {/* Open to referrals (seeker opt-in, off by default) */}
      <section className="card flex flex-col gap-3 p-4">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-sm font-semibold">Open to referrals</div>
            <div className="text-xs text-[var(--color-text-tertiary)]">
              {openToReferrals
                ? "Givers can see an anonymous card for you"
                : canOpenToReferrals
                  ? "Hidden from givers"
                  : "Upload a resume or add an About section to turn this on"}
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={openToReferrals}
            aria-label="Open to referrals"
            disabled={busy || (!openToReferrals && !canOpenToReferrals)}
            onClick={() =>
              save(
                { open_to_referrals: !openToReferrals },
                !openToReferrals ? "You're open to referrals." : "You're hidden from givers."
              )
            }
            className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-60 ${
              openToReferrals ? "bg-[var(--color-primary)]" : "bg-[var(--color-border)]"
            }`}
          >
            <span
              className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${
                openToReferrals ? "left-[22px]" : "left-0.5"
              }`}
            />
          </button>
        </div>

        {openToReferrals && (
          <div className="rounded-[var(--radius-md)] bg-[var(--color-surface-secondary)] p-3">
            <div className="text-overline mb-1">What givers see</div>
            <div className="text-sm font-semibold">{user.job_title || "Your designation"}</div>
            {cardSummary(user.anonymous_summary, [user.company, user.full_name]) && (
              <p className="m-0 mt-1 text-sm text-[var(--color-text-secondary)]">
                {cardSummary(user.anonymous_summary, [user.company, user.full_name])}
              </p>
            )}
            {cardSkills(user.tags).length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {cardSkills(user.tags).map((s) => (
                  <span key={s} className="badge badge-neutral">{s}</span>
                ))}
              </div>
            )}
            <div className="mt-2 text-xs text-[var(--color-text-secondary)]">
              Name, photo, location and employer hidden
            </div>
          </div>
        )}
      </section>

      {editing && (
        <>
          {/* Details */}
          <section className="card flex flex-col gap-3 p-5">
            <h2 className="text-overline m-0">Details</h2>
            <form
              className="grid grid-cols-1 gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                save({ full_name: fullName.trim(), job_title: jobTitle.trim() }, "Details saved.");
              }}
            >
              <label className="flex flex-col gap-1 text-xs font-semibold text-[var(--color-text-secondary)]">
                Full name
                <input className="input" value={fullName} onChange={(e) => setFullName(e.target.value)} required maxLength={80} />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-[var(--color-text-secondary)]">
                Designation
                <input
                  className="input"
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                  placeholder="e.g. Senior Software Engineer"
                  maxLength={80}
                />
              </label>
              <div className="flex justify-end">
                <button type="submit" disabled={busy} className="btn btn-primary btn-sm">
                  {busy ? "Saving…" : "Save details"}
                </button>
              </div>
            </form>
          </section>

          {/* What other members see before a referral is accepted */}
          <section className="card flex flex-col gap-3 p-5">
            <div>
              <h2 className="text-overline m-0">Privacy</h2>
              <p className="text-caption m-0">
                Members see your job title and company. Your name is shown only when a referral between you is accepted, unless you turn it on here.
              </p>
            </div>
            {(
              [
                ["showName", "Show my name", "Easier for people who know you to find you"],
                ["showPhoto", "Show my photo", "Shown next to your job title"],
                ...(verified ? [["aiRequests", "Requests picked by AI", "Anonymous candidates who fit a job at your company. Up to 3 a week"] as const] : []),
              ] as const
            ).map(([key, label, hint]) => {
              const on = key === "aiRequests" ? user.visibility?.[key] !== false : user.visibility?.[key] === true;
              return (
                <div key={key} className="flex min-h-11 items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold">{label}</div>
                    <div className="text-xs text-[var(--color-text-tertiary)]">{hint}</div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={on}
                    aria-label={label}
                    disabled={busy}
                    onClick={() => save({ visibility: { ...user.visibility, [key]: !on } })}
                    className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-60 ${
                      on ? "bg-[var(--color-primary)]" : "bg-[var(--color-border)]"
                    }`}
                  >
                    <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
                  </button>
                </div>
              );
            })}
          </section>

          {/* Resume (PRD A1): upload once, replace or delete at any time */}
          <section className="card flex flex-col gap-3 p-5">
            <div>
              <h2 className="text-overline m-0">Resume</h2>
              <p className="text-caption m-0">
                Used to write your job-fit analysis and anonymous candidate card. Givers never see your name or
                resume unless you choose to share them. Delete anytime.
              </p>
            </div>

            {user.resume_url ? (
              <div className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] bg-[var(--color-surface-secondary)] px-3 py-2.5">
                <a href={user.resume_url} target="_blank" rel="noreferrer" className="truncate text-sm font-semibold text-[var(--color-primary)]">
                  View resume
                </a>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => resumeRef.current?.click()}
                    disabled={uploadingResume || busy}
                    className="btn btn-secondary btn-sm"
                  >
                    {uploadingResume ? "Reading…" : "Replace"}
                  </button>
                  <button
                    type="button"
                    onClick={deleteResume}
                    disabled={uploadingResume || busy}
                    className="btn btn-secondary btn-sm"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => resumeRef.current?.click()}
                disabled={uploadingResume || busy}
                className="btn btn-secondary btn-sm self-start"
              >
                {uploadingResume ? "Reading resume…" : "Upload resume (PDF)"}
              </button>
            )}
            <input
              ref={resumeRef}
              type="file"
              accept="application/pdf"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) uploadResume(f);
                e.target.value = "";
              }}
            />
          </section>

          {/* Work verification */}
          <WorkEmailVerification
            variant="card"
            onDone={(r) =>
              setUser((u) => ({
                ...u,
                work_email_verified_at: new Date().toISOString(),
                work_email_domain: r.domain,
                company: r.company ?? u.company,
              }))
            }
          />

          {/* Referral details: target roles, notice period, where you are right now */}
          <SeekerDetails showVerification={false} />

          {/* Locations (optional) */}
          <section className="card flex flex-col gap-4 p-5">
            <div>
              <h2 className="text-overline m-0">Locations</h2>
              <p className="text-caption m-0">Optional. Used for nearby features.</p>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] bg-[var(--color-surface-secondary)] px-3 py-2.5">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--color-text-secondary)]">Home</div>
                <div className="truncate text-sm">
                  {user.home_name || (user.home_lat != null ? "Current location" : "Not set")}
                </div>
              </div>
              <button type="button" onClick={useCurrentLocation} disabled={busy} className="btn btn-secondary btn-sm shrink-0">
                Use current location
              </button>
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="text-xs font-semibold text-[var(--color-text-secondary)]">Workplace</div>
              <LocationAutocomplete
                value={officeQuery}
                placeholder="Search your office or tech park"
                onChange={setOfficeQuery}
                onSelect={(sel) => {
                  setOfficeQuery(sel.name);
                  save({ office_lat: sel.lat, office_lng: sel.lng, office_name: sel.name }, "Workplace saved.");
                }}
              />
            </div>
          </section>
        </>
      )}

      {/* Footer links */}
      <div className="flex items-center justify-center gap-5 pt-2 text-sm">
        <form action={signOutAction}>
          <button type="submit" className="cursor-pointer border-none bg-transparent p-0 font-semibold text-[var(--color-primary)]">
            Sign out
          </button>
        </form>
        <Link href="/delete-account" className="font-semibold text-[var(--color-error)]">
          Delete account
        </Link>
      </div>

    </div>
  );
}

/** "< 1 month", "3 months", "1 year", "2 years 4 mo". */
function formatMemberFor(createdAt: string | undefined): string {
  const start = createdAt ? new Date(createdAt) : null;
  if (!start || isNaN(start.getTime())) return "—";
  const now = new Date();
  let months = (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth());
  if (now.getDate() < start.getDate()) months -= 1;
  if (months < 1) return "< 1 month";
  if (months < 12) return `${months} month${months === 1 ? "" : "s"}`;
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const label = `${years} year${years === 1 ? "" : "s"}`;
  return rest ? `${label} ${rest} mo` : label;
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 20 20" width="10" height="10" aria-hidden="true" fill="none">
      <path d="M4.5 10.5l3.5 3.5 7.5-8" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
