"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { User } from "@/lib/types";
import { WorkEmailVerification } from "@/components/verification/WorkEmailVerification";
import { LocationAutocomplete } from "@/components/map/LocationAutocomplete";
import { RechargeModal } from "@/components/RechargeModal";
import { signOutAction } from "@/app/actions";

type Notice = { kind: "ok" | "err"; text: string } | null;

/** Compact profile: identity, work verification, locations, credits, account. */
export function ProfileView({ initialUser }: { initialUser: User }) {
  const [user, setUser] = useState<User>(initialUser);
  const [fullName, setFullName] = useState(initialUser.full_name ?? "");
  const [jobTitle, setJobTitle] = useState(initialUser.job_title ?? "");
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  const [balance, setBalance] = useState<number | null>(null);
  const [showRecharge, setShowRecharge] = useState(false);
  const [officeQuery, setOfficeQuery] = useState(initialUser.office_name ?? "");
  const fileRef = useRef<HTMLInputElement>(null);

  const verified = !!user.work_email_verified_at;
  const hasCompany = !!user.company?.trim();
  const initial = (user.full_name || "?").charAt(0).toUpperCase();

  useEffect(() => {
    fetch("/api/referrals", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setBalance(j.balance ?? 0))
      .catch(() => setBalance(null));
  }, []);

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

  /** Saves changes to /api/profile and merges the result into local state. */
  const save = async (body: Record<string, unknown>, success?: string) => {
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
    } catch (err: any) {
      setNotice({ kind: "err", text: err.message || "Could not save. Please try again." });
    } finally {
      setBusy(false);
    }
  };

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
    } catch (err: any) {
      setNotice({ kind: "err", text: err.message || "Could not upload the photo." });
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

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      {/* Identity */}
      <section className="card overflow-hidden">
        <div
          className="h-16"
          style={{ background: "linear-gradient(90deg, var(--color-primary), var(--color-accent))" }}
          aria-hidden="true"
        />
        <div className="flex flex-col gap-3 px-5 pb-5 sm:flex-row sm:items-end sm:gap-4">
          <div className="-mt-10 shrink-0 rounded-full border-4 border-[var(--color-surface)] bg-[var(--color-surface)]">
            {user.profile_photo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={user.profile_photo_url}
                alt=""
                referrerPolicy="no-referrer"
                className="h-20 w-20 rounded-full object-cover"
              />
            ) : (
              <span className="flex h-20 w-20 items-center justify-center rounded-full bg-[var(--color-primary-subtle)] text-2xl font-bold text-[var(--color-primary)]">
                {initial}
              </span>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="truncate text-lg font-bold leading-tight">{user.full_name || "Your name"}</div>
            <div className="truncate text-sm text-[var(--color-text-secondary)]">
              {user.job_title || "Add your designation"}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {verified ? (
                <span className="badge badge-success">
                  <CheckIcon /> Verified
                </span>
              ) : (
                <span className="badge badge-neutral">Unverified</span>
              )}
              {verified && hasCompany ? (
                <span className="badge badge-primary truncate max-w-full">{user.company}</span>
              ) : (
                <span className="text-xs text-[var(--color-text-tertiary)]">Company unlocks after work-email verification</span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={busy}
            className="btn btn-secondary btn-sm shrink-0"
          >
            Change photo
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
        </div>
      </section>

      {notice && (
        <div
          role="status"
          className={`alert ${notice.kind === "ok" ? "alert-info" : "alert-error"}`}
        >
          {notice.text}
        </div>
      )}

      {/* Details */}
      <section className="card flex flex-col gap-3 p-5">
        <h2 className="text-overline m-0">Details</h2>
        <form
          className="grid grid-cols-1 gap-3 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            save({ full_name: fullName.trim(), job_title: jobTitle.trim() }, "Details saved.");
          }}
        >
          <label className="flex flex-col gap-1 text-xs font-semibold text-[var(--color-text-secondary)]">
            Full name
            <input
              className="input"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
              maxLength={80}
            />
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
          <div className="flex justify-end sm:col-span-2">
            <button type="submit" disabled={busy} className="btn btn-primary btn-sm">
              {busy ? "Saving…" : "Save details"}
            </button>
          </div>
        </form>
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

      {/* Credits and account */}
      <section className="card flex flex-col gap-4 p-5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-overline m-0">Credits</h2>
            <p className="m-0 text-lg font-bold text-[var(--color-primary)]">
              {balance === null ? "—" : `${balance} credit${balance === 1 ? "" : "s"}`}
            </p>
          </div>
          <button type="button" onClick={() => setShowRecharge(true)} className="btn btn-primary btn-sm">
            Add credits
          </button>
        </div>

        <div className="divider" />

        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <span className="truncate text-[var(--color-text-secondary)]">{user.email}</span>
          <div className="flex items-center gap-4">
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
      </section>

      <RechargeModal isOpen={showRecharge} onClose={() => setShowRecharge(false)} walletBalance={balance} />
    </div>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 20 20" width="12" height="12" aria-hidden="true" fill="none">
      <path d="M4.5 10.5l3.5 3.5 7.5-8" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
