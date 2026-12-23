"use client";

import { isWorkEmailFresh } from "@/lib/work-email-freshness";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { User } from "@/lib/types";
import { WorkEmailVerification } from "@/components/verification/WorkEmailVerification";
import { SeekerDetails } from "@/components/referrals/SeekerDetails";
import { isSyntheticLinkedInUrl } from "@/lib/linkedin/normalize-url";
import { EditorSheet } from "@/components/profile/EditorSheet";
import { EditProfileSheet, type EditField } from "@/components/profile/EditProfileSheet";
import { signOutAction } from "@/app/actions";

type Notice = { kind: "ok" | "err"; text: string } | null;

/** How long a portfolio page is given to be read before we say it could not be. */
const READING_MS = 90_000;
const NOTICE_LABEL: Record<string, string> = { immediate: "Immediate joiner", "15": "15 days' notice", "30": "30 days' notice", "60": "60 days' notice", "90": "90 days' notice" };

type Sheet = "profile" | "job";

/**
 * Gives an open editor its own step for the phone's Back button. The current state is passed on and the address is left
 * out on purpose: otherwise the Next.js router treats it as a navigation, and can rebuild the page and empty the form.
 */
const addHistoryStep = () => window.history.pushState(window.history.state, "");

/**
 * Profile: how the person appears, what would improve their matches, and their settings.
 * Writing happens in full-screen editors (EditProfileSheet, SeekerDetails); switches and files save on the spot.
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
  const [sheet, setSheet] = useState<Sheet | null>(startEditing ? (focus === "referral-details" ? "job" : "profile") : null);
  const [editField, setEditField] = useState<EditField | undefined>(undefined);
  const dirtyRef = useRef(false);
  // True while the editor has its own step in the browser history, so the phone's Back button closes it.
  const pushedRef = useRef(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  const [referralsMade, setReferralsMade] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const resumeRef = useRef<HTMLInputElement>(null);
  const [uploadingResume, setUploadingResume] = useState(false);
  const [now] = useState(() => Date.now());
  const activelyLooking = Date.parse(user.actively_looking_until ?? "") > now;

  const verified = isWorkEmailFresh(user.work_email_verified_at);
  const hasCompany = !!user.company?.trim();
  // Derived from the user object, so a failed save leaves the switch where it was.
  const openToReferrals = user.open_to_referrals === true;
  // Matching needs text: a resume or an About section (PRD v2, option 1).
  const canOpenToReferrals = !!user.resume_url || !!user.resume_text?.trim() || !!user.about?.trim();

  const openSheet = (next: Sheet, field?: EditField) => {
    dirtyRef.current = false;
    setEditField(field);
    setNotice(null);
    setSheet(next);
    addHistoryStep();
    pushedRef.current = true;
  };
  const closeSheet = useCallback((discard = false) => {
    if (!discard && dirtyRef.current && !window.confirm("Leave without saving your changes?")) return;
    dirtyRef.current = false;
    setSheet(null);
    if (pushedRef.current) {
      window.history.back();
    } else window.history.replaceState(window.history.state, "", "/profile");
  }, []);
  useEffect(() => {
    const onBack = (e: PopStateEvent) => {
      if (!pushedRef.current) return;
      e.stopImmediatePropagation();
      if (dirtyRef.current && !window.confirm("Leave without saving your changes?")) {
        addHistoryStep();
        return;
      }
      pushedRef.current = false;
      dirtyRef.current = false;
      setSheet(null);
    };
    window.addEventListener("popstate", onBack, true);
    return () => window.removeEventListener("popstate", onBack, true);
  }, []);
  const onDirtyChange = useCallback((dirty: boolean) => {
    dirtyRef.current = dirty;
  }, []);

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

  /** Saves the Edit profile form. Returns what went wrong, or null. */
  const saveProfile = async (changes: Record<string, unknown>): Promise<string | null> => {
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(changes),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json) return (res.status < 500 && json?.error) || "Could not save. Please try again.";
      setUser((u) => ({ ...u, ...json }) as User);
      closeSheet(true);
      setNotice({ kind: "ok", text: "Profile saved." });
      window.scrollTo({ top: 0 });
      return null;
    } catch {
      return "Could not save. Check your connection and try again.";
    }
  };

  // While a portfolio page is being read, look for the result every few seconds.
  const [readingUntil, setReadingUntil] = useState(0);
  const portfolioWaiting = !!user.portfolio_url && !user.portfolio_notes;
  const readStarted = Date.parse(user.portfolio_read_at ?? "");
  useEffect(() => {
    const until = portfolioWaiting && readStarted ? readStarted + READING_MS : 0;
    const check = async () => {
      if (Date.now() >= until) return setReadingUntil(0);
      setReadingUntil(until);
      const fresh = (await fetch("/api/profile", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null)) as User | null;
      if (fresh?.portfolio_notes) {
        setUser((u) => ({ ...u, portfolio_notes: fresh.portfolio_notes, anonymous_summary: fresh.anonymous_summary }));
      }
    };
    const first = setTimeout(check, 0);
    const timer = until ? setInterval(check, 6000) : undefined;
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [portfolioWaiting, readStarted]);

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

  const skills = (user.tags ?? []).filter((t) => typeof t === "string" && t.trim());
  const summary = user.anonymous_summary?.trim() || "";
  const linkedin = isSyntheticLinkedInUrl(user.linkedin_profile_url, user.linkedin_sub) ? null : user.linkedin_profile_url;
  const targetRoles = user.target_roles ?? [];
  const hasResume = !!(user.resume_url || user.resume_text?.trim());

  type Todo = { label: string; why: string; sheet: Sheet | "resume"; field?: EditField };
  const steps: (Todo | false)[] = [
    !hasResume && { label: "Upload your resume", why: "Gives AI the most to match you with", sheet: "resume" },
    !user.job_title?.trim() && { label: "Add your job title", why: "The first thing professionals see", sheet: "profile" },
    skills.length < 3 && { label: skills.length ? "Add more skills" : "Add your skills", why: "At least three, so jobs are matched on what you do", sheet: "profile", field: "skills" },
    !summary && { label: "Write a summary", why: "Professionals decide from this", sheet: "profile", field: "summary" },
    "portfolio_url" in user &&
      !user.portfolio_url &&
      !linkedin && { label: "Add a portfolio or LinkedIn link", why: "A portfolio also improves your matches", sheet: "profile", field: "links" },
    targetRoles.length === 0 && { label: "Choose your target roles", why: "Tells AI which jobs to ask about", sheet: "job" },
  ];
  const todo = steps.filter((t): t is Todo => !!t);

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4">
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
        <button type="button" onClick={() => openSheet("profile")} className="btn btn-secondary btn-sm">
          Edit profile
        </button>
      </div>

      {/* Who I am */}
      <section className="card flex items-center gap-4 p-4">
        <button type="button" onClick={() => fileRef.current?.click()} disabled={busy} aria-label="Change profile photo" className="shrink-0 cursor-pointer rounded-2xl border-none bg-transparent p-0">
          <ProfilePhoto user={user} className="h-20 w-20 text-3xl" />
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
        <div className="flex min-w-0 flex-col gap-0.5">
          <div className="break-words text-xl font-bold leading-tight">{user.full_name || "Your name"}</div>
          <div className="break-words text-sm text-[var(--color-text-secondary)]">{user.job_title || "No job title yet"}</div>
          <div className="flex items-center gap-1.5 text-sm font-semibold">
            {user.employment_status === "between_jobs" && user.last_employer?.trim() ? (
              <span>Ex-{user.last_employer.trim()}</span>
            ) : verified && hasCompany ? (
              <>
                <span>{user.company}</span>
                <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[var(--color-success,#1ea64a)] text-white" title="Verified work email">
                  <CheckIcon />
                </span>
              </>
            ) : null}
          </div>
          <div className="text-xs text-[var(--color-text-tertiary)]">
            {[referralsMade ? `${referralsMade} referral${referralsMade === 1 ? "" : "s"} made` : null, `On ProxNet for ${formatMemberFor(user.created_at)}`].filter(Boolean).join(" · ")}
          </div>
        </div>
      </section>

      {notice && (
        <div role="status" className={`alert ${notice.kind === "ok" ? "alert-info" : "alert-error"}`}>
          {notice.text}
        </div>
      )}

      {/* What would improve matches most, best first */}
      {todo.length > 0 && (
        <section className="card flex flex-col p-4" aria-label="Improve your matches">
          <h2 className="m-0 text-base font-semibold">Improve your matches</h2>
          <ul className="m-0 list-none p-0">
            {todo.slice(0, 3).map((t) => (
              <li key={t.label}>
                <button
                  type="button"
                  onClick={() => (t.sheet === "resume" ? resumeRef.current?.click() : openSheet(t.sheet, t.field))}
                  disabled={uploadingResume}
                  className="flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 border-0 bg-transparent p-0 py-2 text-left"
                >
                  <span>
                    <span className="block text-sm font-semibold text-[var(--color-primary)]">{t.label}</span>
                    <span className="block text-xs text-[var(--color-text-secondary)]">{t.why}</span>
                  </span>
                  <span aria-hidden="true" className="text-lg text-[var(--color-text-tertiary)]">›</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* What the person wrote */}
      <section className="card flex flex-col gap-4 p-4" aria-label="About you">
        <SectionTitle title="About you" onEdit={() => openSheet("profile", "summary")} />
        <p className={`m-0 whitespace-pre-line break-words text-sm ${summary ? "" : "text-[var(--color-text-tertiary)]"}`}>{summary || "No summary yet."}</p>
        {skills.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {skills.map((t) => (
              <span key={t} className="badge badge-neutral">{t}</span>
            ))}
          </div>
        )}
        {(user.portfolio_url || linkedin) && (
          <div className="flex flex-col gap-1 text-sm">
            {user.portfolio_url && (
              <div>
                <a href={user.portfolio_url} target="_blank" rel="noopener noreferrer" className="break-all font-semibold text-[var(--color-primary)]">
                  {user.portfolio_url.replace(/^https:\/\/(www\.)?/, "").replace(/\/$/, "")}
                </a>
                <p role="status" className="m-0 text-xs text-[var(--color-text-secondary)]">
                  {user.portfolio_notes
                    ? "Read by AI. Used in your matches."
                    : readingUntil
                      ? "AI is reading this page…"
                      : "We couldn't find work details on this page, so it doesn't affect your matches."}
                </p>
              </div>
            )}
            {linkedin && (
              <a href={linkedin} target="_blank" rel="noopener noreferrer" className="font-semibold text-[var(--color-primary)]">
                LinkedIn profile
              </a>
            )}
          </div>
        )}
      </section>

      {/* Open to referrals (seeker opt-in, off by default) */}
      <section className="card flex flex-col gap-3 p-4">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-sm font-semibold">Open to referrals</div>
            <div className="text-xs text-[var(--color-text-tertiary)]">
              {openToReferrals
                ? "Professionals can find you and offer a referral"
                : canOpenToReferrals
                  ? "Professionals can't find you"
                  : "Upload a resume or write a summary to turn this on"}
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
                !openToReferrals ? "You're open to referrals." : "Professionals can no longer find you."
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
            <p className="m-0 text-xs text-[var(--color-text-secondary)]">
              They see your job title, summary and first five skills. Your name, photo, links and employer stay hidden.
            </p>
          </div>
        )}
      </section>

          {/* Resume (PRD A1): upload once, replace or delete at any time */}
          <section className="card flex flex-col gap-3 p-4">
            <div>
              <h2 className="m-0 text-base font-semibold">Resume</h2>
              <p className="text-caption m-0">
                Used to match you with jobs and to write your summary. Professionals don&apos;t see it. Delete it anytime.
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

          {/* Job search */}
          <section className="card flex flex-col gap-2 p-4" aria-label="Your job search">
            <SectionTitle title="Your job search" onEdit={() => openSheet("job")} />
            <p className="m-0 text-sm">
              {targetRoles.length > 0 ? targetRoles.join(", ") : <span className="text-[var(--color-text-tertiary)]">No target roles yet.</span>}
            </p>
            {(user.notice_period || activelyLooking) && (
              <p className="m-0 text-xs text-[var(--color-text-secondary)]">
                {[activelyLooking ? "Actively looking" : null, user.notice_period ? NOTICE_LABEL[user.notice_period] : null].filter(Boolean).join(" · ")}
              </p>
            )}
          </section>

          {/* What other members see before a referral is accepted */}
          <section className="card flex flex-col gap-3 p-4">
            <div>
              <h2 className="m-0 text-base font-semibold">Privacy</h2>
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

      {sheet === "profile" && (
        <EditProfileSheet
          user={user}
          focus={editField}
          photo={
            <div className="flex items-center gap-4">
              <ProfilePhoto user={user} className="h-16 w-16 text-2xl" />
              <button type="button" onClick={() => fileRef.current?.click()} disabled={busy} className="btn btn-secondary btn-sm">
                {busy ? "Uploading…" : user.profile_photo_url ? "Change photo" : "Add photo"}
              </button>
            </div>
          }
          onDirtyChange={onDirtyChange}
          onClose={() => closeSheet()}
          onSave={saveProfile}
        />
      )}
      {sheet === "job" && (
        <EditorSheet title="Your job search" closeLabel="Close" onClose={() => closeSheet()}>
          <div onChange={() => onDirtyChange(true)}>
            <SeekerDetails
              showVerification={false}
              onSaved={(p) => {
                setUser((u) => ({ ...u, ...p }) as User);
                closeSheet(true);
                setNotice({ kind: "ok", text: "Job search saved." });
                window.scrollTo({ top: 0 });
              }}
            />
          </div>
        </EditorSheet>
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

function ProfilePhoto({ user, className }: { user: User; className: string }) {
  return user.profile_photo_url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={user.profile_photo_url} alt="" referrerPolicy="no-referrer" className={`${className} rounded-2xl border border-[var(--color-border)] object-cover`} />
  ) : (
    <span className={`${className} flex items-center justify-center rounded-2xl border border-[var(--color-border)] bg-[var(--color-primary-subtle)] font-bold text-[var(--color-primary)]`}>
      {(user.full_name || "?").charAt(0).toUpperCase()}
    </span>
  );
}

function SectionTitle({ title, onEdit }: { title: string; onEdit: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 className="m-0 text-base font-semibold">{title}</h2>
      <button
        type="button"
        onClick={onEdit}
        aria-label={`Edit ${title.toLowerCase()}`}
        className="min-h-9 cursor-pointer border-none bg-transparent p-0 text-sm font-semibold text-[var(--color-primary)]"
      >
        Edit
      </button>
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
