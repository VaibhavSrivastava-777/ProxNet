"use client";

import { useEffect, useRef, useState } from "react";
import type { User } from "@/lib/types";
import { isSyntheticLinkedInUrl } from "@/lib/linkedin/normalize-url";
import { EditorSheet } from "@/components/profile/EditorSheet";

export type EditField = "summary" | "skills" | "links";

const SUMMARY_MAX = 600;
const MAX_SKILLS = 15;

const savedLinkedIn = (u: User) => (isSyntheticLinkedInUrl(u.linkedin_profile_url, u.linkedin_sub) ? "" : u.linkedin_profile_url ?? "");

/** Everything a person writes about themselves, in one form with one Save. */
export function EditProfileSheet({
  user,
  focus,
  photo,
  onDirtyChange,
  onClose,
  onSave,
}: {
  user: User;
  focus?: EditField;
  /** The photo control, which saves on its own. */
  photo: React.ReactNode;
  onDirtyChange: (dirty: boolean) => void;
  onClose: () => void;
  /** Resolves to an error message, or null once saved. */
  onSave: (changes: Record<string, unknown>) => Promise<string | null>;
}) {
  const [initial] = useState(() => ({
    full_name: user.full_name ?? "",
    job_title: user.job_title ?? "",
    summary: user.anonymous_summary ?? "",
    tags: (user.tags ?? []).filter((t) => typeof t === "string" && t.trim()),
    linkedin_profile_url: savedLinkedIn(user),
    portfolio_url: user.portfolio_url ?? "",
  }));
  const [form, setForm] = useState(initial);
  const [skill, setSkill] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const hasPortfolio = "portfolio_url" in user;
  const canWriteSummary = !!(user.resume_text?.trim() || user.about?.trim() || user.professional_bio?.trim() || form.tags.length);

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((f) => ({ ...f, [key]: value }));

  /** Skills typed so far plus anything still in the box, so pressing Save never loses one. */
  const withPending = (tags: string[], text: string) => {
    const out = [...tags];
    for (const part of text.split(",")) {
      const t = part.trim().replace(/\s+/g, " ").slice(0, 40);
      if (t && out.length < MAX_SKILLS && !out.some((x) => x.toLowerCase() === t.toLowerCase())) out.push(t);
    }
    return out;
  };
  const addSkill = (text = skill) => {
    set("tags", withPending(form.tags, text));
    setSkill("");
  };

  const dirty = skill.trim() !== "" || JSON.stringify(form) !== JSON.stringify(initial);
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);

  useEffect(() => {
    if (!focus) return;
    const el = document.getElementById(`edit-${focus}`);
    el?.scrollIntoView({ block: "center" });
    el?.focus({ preventScroll: true });
  }, [focus]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const next = {
      ...form,
      full_name: form.full_name.trim(),
      job_title: form.job_title.trim(),
      summary: form.summary.trim(),
      linkedin_profile_url: form.linkedin_profile_url.trim(),
      portfolio_url: form.portfolio_url.trim(),
      tags: withPending(form.tags, skill),
    };
    const changes = Object.fromEntries(
      Object.entries(next).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(initial[k as keyof typeof initial]))
    );
    if (Object.keys(changes).length === 0) return onClose();
    setSaving(true);
    setError(null);
    const problem = await onSave(changes);
    if (problem) {
      setSaving(false);
      setError(problem);
      requestAnimationFrame(() => errorRef.current?.scrollIntoView({ block: "center" }));
    }
  };

  const label = "flex flex-col gap-1.5 text-sm font-semibold";
  const hint = "text-xs font-normal text-[var(--color-text-secondary)]";
  return (
    <EditorSheet
      title="Edit profile"
      onClose={() => !saving && onClose()}
      action={
        <button type="submit" form="edit-profile" disabled={saving} className="btn btn-primary btn-sm">
          {saving ? "Saving…" : "Save"}
        </button>
      }
    >
      <form id="edit-profile" onSubmit={submit} className="flex flex-col gap-6">
        {error && (
          <p ref={errorRef} role="alert" className="alert alert-error m-0">
            {error}
          </p>
        )}

        <div className="flex flex-col gap-4">
          {photo}
          <label className={label}>
            Name
            <input className="input" value={form.full_name} onChange={(e) => set("full_name", e.target.value)} required maxLength={80} autoComplete="name" />
          </label>
          <label className={label}>
            Job title
            <input className="input" value={form.job_title} onChange={(e) => set("job_title", e.target.value)} required maxLength={80} placeholder="e.g. Senior Software Engineer" />
          </label>
        </div>

        <div className={label}>
          <label htmlFor="edit-summary">Summary</label>
          <span className={hint}>
            {user.show_name_to_verified || user.visibility?.showName ? "What professionals read first." : "What professionals read before they know who you are."} Leave out your name and employer.
          </span>
          <textarea
            id="edit-summary"
            className="input min-h-[150px]"
            value={form.summary}
            onChange={(e) => set("summary", e.target.value)}
            maxLength={SUMMARY_MAX}
            placeholder="e.g. Backend engineer with 6 years in payments. Built APIs handling 2M transactions a day in Java and Kafka."
          />
          <span className="flex items-center justify-between gap-3">
            {form.summary && canWriteSummary ? (
              <button
                type="button"
                onClick={() => set("summary", "")}
                className="min-h-9 cursor-pointer border-none bg-transparent p-0 text-sm font-semibold text-[var(--color-primary)]"
              >
                Clear and let AI write it
              </button>
            ) : (
              <span className={hint}>{canWriteSummary ? "Empty: AI writes it from your resume and skills when you save." : "Tip: numbers and tools make it stronger."}</span>
            )}
            <span className={`${hint} shrink-0`}>{form.summary.length}/{SUMMARY_MAX}</span>
          </span>
        </div>

        <div className={label}>
          <label htmlFor="edit-skills">Skills</label>
          <span className={hint}>Put your strongest first. Professionals see the first five, and all of them count towards your fit.</span>
          {form.tags.length > 0 && (
            <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
              {form.tags.map((t) => (
                <li key={t} className="flex min-h-9 items-center gap-1 rounded-full bg-[var(--color-surface-secondary)] pl-3 text-sm font-normal">
                  {t}
                  <button
                    type="button"
                    aria-label={`Remove ${t}`}
                    onClick={() => set("tags", form.tags.filter((x) => x !== t))}
                    className="flex h-9 w-9 cursor-pointer items-center justify-center border-none bg-transparent text-base text-[var(--color-text-secondary)]"
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
          {form.tags.length < MAX_SKILLS ? (
            <span className="flex gap-2">
              <input
                id="edit-skills"
                className="input flex-1"
                value={skill}
                onChange={(e) => (e.target.value.includes(",") ? addSkill(e.target.value) : setSkill(e.target.value))}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    addSkill();
                  }
                }}
                placeholder="e.g. Python"
                enterKeyHint="done"
              />
              <button type="button" onClick={() => addSkill()} disabled={!skill.trim()} className="btn btn-secondary btn-sm">
                Add
              </button>
            </span>
          ) : (
            <span className={hint}>That&apos;s the maximum of {MAX_SKILLS}. Remove one to add another.</span>
          )}
        </div>

        <div className="flex flex-col gap-4">
          <div>
            <h3 className="m-0 text-sm font-semibold">Links</h3>
            <p className={`m-0 mt-1 ${hint}`}>A professional sees these only after accepting your referral, because they show who you are.</p>
          </div>
          {hasPortfolio && (
            <label className={label}>
              Portfolio, GitHub or website
              <input
                id="edit-links"
                className="input"
                value={form.portfolio_url}
                onChange={(e) => set("portfolio_url", e.target.value)}
                placeholder="yourname.com or github.com/you"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                maxLength={300}
              />
              <span className={hint}>AI reads this page and uses the skills and projects on it to improve your matches.</span>
            </label>
          )}
          <label className={label}>
            LinkedIn
            <input
              id={hasPortfolio ? undefined : "edit-links"}
              className="input"
              value={form.linkedin_profile_url}
              onChange={(e) => set("linkedin_profile_url", e.target.value)}
              placeholder="linkedin.com/in/your-name"
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              maxLength={300}
            />
            <span className={hint}>
              LinkedIn doesn&apos;t let us read profiles. To use yours for matching, choose More, then Save to PDF on LinkedIn and upload it as your resume.
            </span>
          </label>
        </div>
      </form>
    </EditorSheet>
  );
}
