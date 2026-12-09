"use client";

import { CompanyLogo } from "@/components/referrals/CompanyLogo";
import { MatchesFeed } from "@/components/referrals/MatchesFeed";
import { SeekerDetails } from "@/components/referrals/SeekerDetails";
import { PostAcceptChecklist } from "@/components/referrals/PostAcceptChecklist";
import { isWorkEmailFresh } from "@/lib/work-email-freshness";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { WorkEmailVerification } from "@/components/verification/WorkEmailVerification";
import { VerificationBadge } from "@/components/verification/VerificationBadge";
import { ReferralSearch } from "@/components/referrals/ReferralSearch";

const MAX_ROLE_TEXT = 4000;

type Company = { key: string; name: string; count: number; verifiedCount: number; logoUrl: string | null };
type Giver = {
  id: string;
  name: string;
  title: string | null;
  photo: string | null;
  verified: boolean;
  tenure?: string | null;
  replyTime?: string | null;
  responseRate?: number | null;
};
type PersonResult = {
  id: string;
  headline: string;
  summary: string | null;
  skills?: string[];
  trust?: { rung: number; label: string };
  tenure?: string | null;
  noticePeriod?: string | null;
  activelyLooking?: boolean;
  fit?: number | null;
};
type Person = {
  id: string;
  full_name: string | null;
  job_title: string | null;
  company: string | null;
  work_email_verified_at?: string | null;
} | null;
type Req = {
  id: string;
  seeker_id: string;
  giver_id: string;
  company: string;
  status: "requested" | "declined" | "accepted" | "referral_posted" | "completed" | "expired" | "offered" | "withdrawn";
  direction?: "seeker_initiated" | "giver_initiated";
  role_title?: string | null;
  note?: string | null;
  remindersMuted?: boolean;
  thread_id: string | null;
  referral_link: string | null;
  created_at: string;
  seeker: Person;
  giver: Person;
};
type OpenRole = { id: string; title: string; location: string | null; url: string | null };
type CandidateSignals = {
  tenure: string | null;
  noticePeriod: string | null;
  activelyLooking: boolean;
  replyTime: string | null;
  responseRate: number | null;
  lastActiveAt: string | null;
};
type CandidateCard = {
  id: string;
  headline: string;
  summary: string | null;
  skills: string[];
  fit: number | null;
  trust: { rung: number; label: string };
  sharedHistory: boolean;
  alreadyVouched: boolean;
  signals: CandidateSignals;
};
type Hub = { balance: number; verified: boolean; creditCost: number; asSeeker: Req[]; asGiver: Req[] };
type Tab = "find" | "candidates" | "activity";
type ActivitySection = "for-you" | "sent";
type Notice = { kind: "ok" | "err"; text: string };

const STATUS_TEXT: Record<Req["status"], string> = {
  requested: "Waiting for a response",
  offered: "Offer sent. Waiting for a response.",
  declined: "Declined",
  accepted: "Accepted. Chat is open.",
  referral_posted: "Referral posted. Confirm once you have it.",
  completed: "Completed",
  expired: "Expired. No response in time.",
  withdrawn: "Withdrawn.",
};

export function ReferralHub({ hasResume = true }: { hasResume?: boolean }) {
  // Mode switch: the user's choice wins; otherwise verified givers land on "Refer someone".
  const [pickedTab, setPickedTab] = useState<Tab | null>(null);
  const [activitySection, setActivitySection] = useState<ActivitySection>("for-you");
  const [hub, setHub] = useState<Hub | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const dismissNotice = useCallback(() => setNotice(null), []);
  const [busyId, setBusyId] = useState<string | null>(null);
  // Lives here (not in FindReferral) so switching tabs does not reload it.
  const [companies, setCompanies] = useState<Company[] | null>(null);
  const [selectedCompany, setSelectedCompany] = useState<Company | null>(null);
  // Set when the user clears a company that came in via the analyzer link (?company=).
  const [dismissedCompany, setDismissedCompany] = useState<string | null>(null);
  // Find a referral lists verified professionals only (unverified people are counted, not offered).
  const verifiedOnly = true;
  // Withdraw confirmation is a sheet, not a browser dialog.
  const [withdrawId, setWithdrawId] = useState<string | null>(null);

  // Coming from the job-fit analyzer: /referrals?company=...&role=...
  const searchParams = useSearchParams();
  const requestedCompany = searchParams.get("company");
  const requestedRole = searchParams.get("role");
  const autoCompany =
    requestedCompany && requestedCompany !== dismissedCompany && companies
      ? companies.find((c) => c.name.toLowerCase() === requestedCompany.toLowerCase()) ?? null
      : null;
  const activeCompany = selectedCompany ?? autoCompany;
  const handleSelectCompany = (c: Company | null) => {
    if (c === null && requestedCompany) setDismissedCompany(requestedCompany);
    setSelectedCompany(c);
  };

  const loadHub = useCallback(async () => {
    const res = await fetch("/api/referrals", { cache: "no-store" });
    if (res.ok) setHub(await res.json());
  }, []);

  useEffect(() => {
    loadHub();
    fetch("/api/referrals/companies", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setCompanies(j.companies ?? []))
      .catch(() => setCompanies([]));
  }, [loadHub]);

  /** POST to an API route, show any error, and refresh the hub on success. */
  const act = useCallback(
    async (id: string, url: string, body?: unknown, successText?: string) => {
      setBusyId(id);
      setNotice(null);
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          setNotice({ kind: "err", text: json.error || "Something went wrong. Please try again." });
          return null;
        }
        if (successText) setNotice({ kind: "ok", text: successText });
        await loadHub();
        return json;
      } finally {
        setBusyId(null);
      }
    },
    [loadHub]
  );

  // Requests people sent me. Offers I sent live under Sent, not here.
  const incoming = (hub?.asGiver ?? []).filter(
    (r) =>
      r.direction !== "giver_initiated" &&
      r.status !== "declined" &&
      r.status !== "withdrawn" &&
      r.status !== "completed" &&
      r.status !== "expired"
  );
  // Offers a giver made to me as a candidate, waiting for my answer.
  const offersForMe = (hub?.asSeeker ?? []).filter((r) => r.direction === "giver_initiated" && r.status === "offered");
  // Offers I sent as a giver (anonymous until the candidate accepts).
  const offersSent = (hub?.asGiver ?? []).filter((r) => r.direction === "giver_initiated");
  // My own requests, plus accepted offers I received (offers still waiting for me are under For you).
  const sentToMe = (hub?.asSeeker ?? []).filter((r) => r.status !== "offered");

  const withdraw = (id: string) => setWithdrawId(id);
  const tab: Tab = pickedTab ?? (hub?.verified ? "candidates" : "find");
  const setTab = setPickedTab;
  const pendingIncoming = incoming.filter((r) => r.status === "requested").length + offersForMe.length;
  // Credits are off by default (PRD v2, section 7); the copy only mentions them when the server charges.
  const creditsOn = (hub?.creditCost ?? 0) > 0;

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <header className="flex items-center justify-between gap-3 rounded-xl bg-[var(--color-lilac-subtle)] p-4">
        <div className="min-w-0">
          <h1 className="text-h2 m-0 max-sm:text-lg">Referrals</h1>
          <p className="text-caption m-0 max-sm:hidden">
            {creditsOn
              ? "Ask a professional at your target company. You pay 1 credit only when they accept."
              : "Ask a professional at your target company."}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Link href="/analyze" className="btn btn-primary btn-sm no-underline">
            Check job fit
          </Link>
        </div>
      </header>

      {hub && !hub.verified && (
        <p className="m-0 rounded-lg bg-[var(--color-accent-subtle)] px-4 py-2 text-sm">
          Verify your work email to give referrals. You can still request them.
        </p>
      )}

      <WorkEmailVerification />

      {!hasResume && <ResumeBanner />}

      <nav
        className="sticky top-0 z-10 -mx-4 bg-[var(--color-bg)] px-4 pb-2 pt-1 sm:static sm:mx-0 sm:bg-transparent sm:p-0 sm:border-b sm:border-[var(--color-border-light)] sm:pb-2"
        aria-label="Referral sections"
      >
        <div className="flex gap-1 rounded-xl bg-[var(--color-surface-hover)] p-1 sm:gap-1.5 sm:rounded-none sm:bg-transparent sm:p-0">
          <TabButton active={tab === "find"} onClick={() => setTab("find")} icon={<SearchIcon />}>
            Get referred
          </TabButton>
          <TabButton active={tab === "candidates"} onClick={() => setTab("candidates")} icon={<UsersIcon />}>
            Refer someone
          </TabButton>
          <TabButton active={tab === "activity"} onClick={() => setTab("activity")} icon={<InboxIcon />}>
            Activity
            {pendingIncoming > 0 && (
              <span className="rounded-full bg-[var(--color-accent)] px-1.5 text-[11px] font-bold leading-4 text-white">
                {pendingIncoming}
              </span>
            )}
          </TabButton>
        </div>
      </nav>

      {withdrawId && (
        <ConfirmSheet
          title="Withdraw this referral?"
          body="This closes it for both of you. You can request again later."
          confirmLabel="Withdraw"
          busy={busyId === withdrawId}
          onCancel={() => setWithdrawId(null)}
          onConfirm={async () => {
            const id = withdrawId;
            setWithdrawId(null);
            await act(id, `/api/referrals/${id}/withdraw`, undefined, "Withdrawn.");
          }}
        />
      )}

      {notice && <Toast notice={notice} onDismiss={dismissNotice} />}

      {tab === "find" && requestedRole && activeCompany && (
        <p className="m-0 text-sm text-[var(--color-text-secondary)]">
          Looking for a referral for <strong className="text-[var(--color-text)]">{requestedRole}</strong> at {activeCompany.name}.
        </p>
      )}

      {tab === "find" && (
        <MatchesFeed
          onSent={(text) => {
            setNotice({ kind: "ok", text });
            loadHub();
          }}
        />
      )}

      {tab === "find" && <SeekerDetails />}

      {tab === "find" && <h2 className="text-h3 m-0 mt-2">Browse by company</h2>}

      {tab === "find" && (
        <FindReferral
          balance={hub?.balance ?? 0}
          creditsOn={creditsOn}
          canRequest={true}
          busyId={busyId}
          companies={companies}
          selected={activeCompany}
          onSelect={handleSelectCompany}
          verifiedOnly={verifiedOnly}
          onRequest={(giverId) =>
            act(
              giverId,
              "/api/referrals",
              { giverId },
              creditsOn ? "Request sent. You'll be charged 1 credit only if they accept." : "Request sent."
            )
          }
        />
      )}

      {tab === "candidates" && (
        <>
          {hub?.verified && <PipelineHeader requests={hub.asGiver} />}
          <ProfessionalSearch
            verified={!!hub?.verified}
            onOffered={(text) => {
              setNotice({ kind: "ok", text });
              loadHub();
            }}
          />
        <CandidateFinder
          verified={!!hub?.verified}
          onOffered={(text) => {
            setNotice({ kind: "ok", text });
            loadHub();
          }}
        />
        </>
      )}

      {tab === "activity" && (
        <div className="flex flex-col gap-4">
          <div className="flex gap-1 self-start rounded-full bg-[var(--color-surface-hover)] p-1" role="tablist" aria-label="Activity">
            {(
              [
                { key: "for-you", label: "For you" },
                { key: "sent", label: "Sent" },
              ] as const
            ).map((s) => (
              <button
                key={s.key}
                type="button"
                role="tab"
                aria-selected={activitySection === s.key}
                onClick={() => setActivitySection(s.key)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  activitySection === s.key
                    ? "bg-[var(--color-surface)] text-[var(--color-text)] shadow-sm"
                    : "text-[var(--color-text-secondary)]"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          {activitySection === "for-you" ? (
            <div className="flex flex-col gap-4">
            {offersForMe.length > 0 && (
              <OfferList
                offers={offersForMe}
                busyId={busyId}
                onRespond={(id, action) =>
                  act(
                    id,
                    `/api/referrals/${id}/respond`,
                    { action },
                    action === "accept" ? "Offer accepted. The chat is open." : "Offer declined."
                  )
                }
                onMute={(id, muted) => act(id, `/api/referrals/${id}/mute`, { muted }, muted ? "Reminders muted." : "Reminders on.")}
              />
            )}
            <RequestList
              empty="No requests for you right now."
              requests={incoming}
              role="giver"
              canAccept={!!hub?.verified}
              creditsOn={creditsOn}
              busyId={busyId}
              onAccept={(id) =>
                act(
                  id,
                  `/api/referrals/${id}/accept`,
                  undefined,
                  creditsOn ? "Accepted. The seeker has been charged 1 credit." : "Accepted. The chat is open."
                )
              }
              onDecline={(id) => act(id, `/api/referrals/${id}/decline`, undefined, "Request declined.")}
              onPost={(id, link) => act(id, `/api/referrals/${id}/post`, { link }, "Referral posted in the chat.")}
              onWithdraw={withdraw}
            />
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {offersSent.length > 0 && (
                <OfferSentList
                  offers={offersSent}
                  busyId={busyId}
                  onPost={(id, link) => act(id, `/api/referrals/${id}/post`, { link }, "Referral posted in the chat.")}
                  onMute={(id, muted) => act(id, `/api/referrals/${id}/mute`, { muted }, muted ? "Reminders muted." : "Reminders on.")}
                  onWithdraw={withdraw}
                />
              )}
              <RequestList
                empty="You have not asked for any referrals yet."
                requests={sentToMe}
                role="seeker"
                busyId={busyId}
                onConfirm={(id) =>
                  act(
                    id,
                    `/api/referrals/${id}/confirm`,
                    undefined,
                    creditsOn ? "Thanks. The professional has been credited." : "Thanks. Referral confirmed."
                  )
                }
                onWithdraw={withdraw}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Giver pipeline counts, shown at the top of "Refer someone" (UX review section 6). */
function PipelineHeader({ requests }: { requests: Req[] }) {
  const count = (statuses: Req["status"][]) => requests.filter((r) => statuses.includes(r.status)).length;
  const cells = [
    { label: "Pending", value: count(["requested", "offered"]) },
    { label: "Accepted", value: count(["accepted"]) },
    { label: "Submitted", value: count(["referral_posted"]) },
    { label: "Confirmed", value: count(["completed"]) },
  ];
  return (
    <div className="grid grid-cols-4 gap-2 rounded-[var(--radius-lg)] bg-[var(--color-surface)] p-3 shadow-[var(--shadow-card)]">
      {cells.map((c) => (
        <div key={c.label} className="text-center">
          <div className="text-lg font-bold">{c.value}</div>
          <div className="text-[11px] text-[var(--color-text-secondary)]">{c.label}</div>
        </div>
      ))}
    </div>
  );
}

/** Bottom-sheet form for an offer: optional role field, note, send. Replaces the inline offer form. */
function OfferSheet({
  title,
  subtitle,
  roleInput,
  note,
  onNoteChange,
  error,
  sending,
  onCancel,
  onSend,
}: {
  title: string;
  subtitle?: string | null;
  roleInput?: { value: string; onChange: (v: string) => void; placeholder: string };
  note: string;
  onNoteChange: (v: string) => void;
  error: string | null;
  sending: boolean;
  onCancel: () => void;
  onSend: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center" onClick={onCancel}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="offer-sheet-title"
        onClick={(e) => e.stopPropagation()}
        className="card flex w-full max-w-md flex-col gap-3 p-5"
      >
        <div className="min-w-0">
          <h2 id="offer-sheet-title" className="text-h3 m-0">{title}</h2>
          {subtitle && <p className="m-0 text-sm text-[var(--color-text-secondary)] break-words">{subtitle}</p>}
        </div>
        {roleInput && (
          <input
            className="input"
            value={roleInput.value}
            onChange={(e) => roleInput.onChange(e.target.value)}
            placeholder={roleInput.placeholder}
            maxLength={80}
            aria-label="Role title"
          />
        )}
        <textarea
          className="input min-h-[96px]"
          value={note}
          onChange={(e) => onNoteChange(e.target.value)}
          maxLength={200}
          placeholder="Optional note (200 characters max)"
          aria-label="Note to candidate"
        />
        {error && <p className="m-0 text-sm text-red-600 dark:text-red-400">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onCancel} disabled={sending} className="btn btn-secondary btn-sm">
            Cancel
          </button>
          <button type="button" onClick={onSend} disabled={sending} className="btn btn-primary btn-sm">
            {sending ? "Sending…" : "Send offer"}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Short-lived status message above the mobile nav. Errors stay a little longer. */
function Toast({ notice, onDismiss }: { notice: Notice; onDismiss: () => void }) {
  useEffect(() => {
    const timer = window.setTimeout(onDismiss, notice.kind === "err" ? 6000 : 4000);
    return () => window.clearTimeout(timer);
  }, [notice, onDismiss]);
  return (
    <div
      role="status"
      className={`fixed bottom-24 left-1/2 z-50 flex w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 items-start justify-between gap-3 rounded-xl px-4 py-3 text-sm shadow-lg md:bottom-6 ${
        notice.kind === "ok" ? "bg-[var(--color-text)] text-[var(--color-surface)]" : "bg-red-600 text-white"
      }`}
    >
      <span>{notice.text}</span>
      <button type="button" onClick={onDismiss} aria-label="Dismiss" className="border-none bg-transparent p-0 text-inherit opacity-80 cursor-pointer">
        ×
      </button>
    </div>
  );
}

function ConfirmSheet({
  title,
  body,
  confirmLabel,
  busy,
  onCancel,
  onConfirm,
}: {
  title: string;
  body: string;
  confirmLabel: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center" onClick={onCancel}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-sheet-title"
        onClick={(e) => e.stopPropagation()}
        className="card flex w-full max-w-md flex-col gap-3 p-5"
      >
        <h2 id="confirm-sheet-title" className="text-h3 m-0">{title}</h2>
        <p className="m-0 text-sm text-[var(--color-text-secondary)]">{body}</p>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onCancel} disabled={busy} className="btn btn-sm">
            Keep it
          </button>
          <button type="button" onClick={onConfirm} disabled={busy} className="btn btn-primary btn-sm">
            {busy ? "Working…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

const RESUME_BANNER_KEY = "proxnet-resume-banner-hidden-until";
const RESUME_BANNER_DAYS = 7;
const bannerListeners = new Set<() => void>();

function subscribeBanner(listener: () => void) {
  bannerListeners.add(listener);
  return () => {
    bannerListeners.delete(listener);
  };
}
function isResumeBannerHidden(): boolean {
  try {
    return Date.now() < Number(localStorage.getItem(RESUME_BANNER_KEY) || 0);
  } catch {
    return false;
  }
}
function hideResumeBanner() {
  try {
    localStorage.setItem(RESUME_BANNER_KEY, String(Date.now() + RESUME_BANNER_DAYS * 24 * 60 * 60 * 1000));
  } catch {
    // Storage unavailable (private mode): the banner returns on the next visit.
  }
  bannerListeners.forEach((l) => l());
}

/** Shown on Referrals when no resume is on file. "Not now" hides it for 7 days. */
function ResumeBanner() {
  // Server render shows nothing, so the banner never flashes for people who dismissed it.
  const hidden = useSyncExternalStore(subscribeBanner, isResumeBannerHidden, () => true);
  if (hidden) return null;
  return (
    <section className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="m-0 font-semibold">Get discovered. Add your resume.</p>
        <p className="m-0 text-sm text-[var(--color-text-secondary)]">
          Professionals at companies hiring for your skills can offer you referrals. Your name stays hidden until you accept.
        </p>
      </div>
      <div className="flex shrink-0 gap-2">
        <button type="button" onClick={hideResumeBanner} className="btn btn-sm">
          Not now
        </button>
        <Link href="/profile?complete=referrals" className="btn btn-primary btn-sm no-underline">
          Upload resume
        </Link>
      </div>
    </section>
  );
}

function Skeleton({ className }: { className: string }) {
  return <div aria-hidden="true" className={`animate-pulse rounded-[var(--radius-lg)] bg-[var(--color-surface-hover)] ${className}`} />;
}

function SkeletonGrid() {
  return (
    <div role="status" aria-label="Loading companies" className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3">
      {Array.from({ length: 6 }).map((_, i) => (
        <Skeleton key={i} className="h-24" />
      ))}
    </div>
  );
}

function SkeletonList() {
  return (
    <div role="status" aria-label="Loading professionals" className="flex flex-col gap-2">
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-16" />
      ))}
    </div>
  );
}

function TabButton({
  active,
  onClick,
  icon,
  children,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-2 text-sm font-semibold transition-all active:scale-[0.97] sm:flex-none sm:rounded-full sm:px-4 sm:py-1.5 ${
        active
          ? "bg-[var(--color-primary)] text-[var(--color-text-inverse)] shadow-sm sm:bg-[var(--color-primary)]"
          : "text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text)]"
      }`}
    >
      {icon}
      {children}
    </button>
  );
}

/** Inline outline icons (no icon library in this project). */
function TabIcon({ children }: { children: React.ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
      {children}
    </svg>
  );
}

function SearchIcon() {
  return (
    <TabIcon>
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-3.5-3.5" />
    </TabIcon>
  );
}

function InboxIcon() {
  return (
    <TabIcon>
      <path d="M22 12h-6l-2 3h-4l-2-3H2" />
      <path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
    </TabIcon>
  );
}

function SendIcon() {
  return (
    <TabIcon>
      <path d="M22 2L11 13" />
      <path d="M22 2l-7 20-4-9-9-4 20-7z" />
    </TabIcon>
  );
}

/** Step 1: company logos. Step 2: professionals at that company. */
type FindProps = React.ComponentProps<typeof CompanyBrowse>;

/** Search bar (companies and designations) above the company browser. */
function FindReferral(props: FindProps & { verifiedOnly: boolean }) {
  const [query, setQuery] = useState("");
  const searching = query.trim().length >= 2;
  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <ReferralSearch
            query={query}
            onQueryChange={setQuery}
            verifiedOnly={props.verifiedOnly}
            balance={props.balance}
            creditsOn={props.creditsOn}
            canRequest={props.canRequest}
            busyId={props.busyId}
            onRequest={props.onRequest}
            onOpenCompany={(c) => {
              setQuery("");
              props.onSelect(c);
            }}
          />
        </div>
      </div>
      {!searching && <CompanyBrowse {...props} />}
    </div>
  );
}

function CompanyBrowse({
  balance,
  creditsOn,
  canRequest,
  busyId,
  companies,
  selected,
  onSelect,
  onRequest,
  verifiedOnly,
}: {
  balance: number;
  creditsOn: boolean;
  canRequest: boolean;
  busyId: string | null;
  companies: Company[] | null;
  selected: Company | null;
  onSelect: (company: Company | null) => void;
  onRequest: (giverId: string) => Promise<unknown>;
  verifiedOnly: boolean;
}) {
  const setSelected = onSelect;
  const [givers, setGivers] = useState<Giver[] | null>(null);
  const [joiningSoon, setJoiningSoon] = useState(0);
  const visibleGivers = (givers ?? []).filter((g) => !verifiedOnly || g.verified);

  useEffect(() => {
    if (!selected) return;
    setGivers(null);
    fetch(`/api/referrals/givers?company=${encodeURIComponent(selected.name)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        setGivers(j.givers ?? []);
        setJoiningSoon(j.unverifiedCount ?? 0);
      })
      .catch(() => setGivers([]));
  }, [selected]);

  if (!selected) {
    if (companies === null) return <SkeletonGrid />;
    const visible = verifiedOnly ? companies.filter((c) => c.verifiedCount > 0) : companies;
    if (visible.length === 0) {
      return (
        <p className="text-sm text-[var(--color-text-secondary)]">
          {verifiedOnly ? "No verified professionals yet. Turn off “Verified only” to see everyone." : "No companies yet. Check back soon."}
        </p>
      );
    }
    return (
      <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 list-none p-0 m-0">
        {visible.map((c) => {
          const shown = verifiedOnly ? c.verifiedCount : c.count;
          return (
            <li key={c.key}>
              <button
                type="button"
                onClick={() => setSelected(c)}
                className="card flex w-full flex-col items-center gap-1.5 p-3 text-center cursor-pointer active:scale-[0.98] transition-transform sm:gap-2 sm:p-4"
              >
                <CompanyLogo name={c.name} logoUrl={c.logoUrl} />
                <span className="text-sm font-semibold break-words w-full">{c.name}</span>
                <span className="text-xs text-[var(--color-text-secondary)]">
                  {shown} {verifiedOnly ? "verified" : shown === 1 ? "professional" : "professionals"}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <section className="flex flex-col gap-4">
      <button
        type="button"
        onClick={() => {
          setSelected(null);
          setGivers(null);
        }}
        className="self-start text-sm font-semibold text-[var(--color-primary)] bg-transparent border-none cursor-pointer p-0"
      >
        ← All companies
      </button>

      <div className="flex items-center gap-3">
        <CompanyLogo name={selected.name} logoUrl={selected.logoUrl} />
        <h2 className="text-h3 m-0">{selected.name}</h2>
      </div>

      {givers === null && <SkeletonList />}
      {givers !== null && givers.length === 0 && (
        <p className="text-sm text-[var(--color-text-secondary)]">No one from {selected.name} has joined yet.</p>
      )}
      {givers !== null && givers.length > 0 && visibleGivers.length === 0 && (
        <p className="text-sm text-[var(--color-text-secondary)]">No verified professionals at {selected.name} yet.</p>
      )}

      <ul className="flex flex-col list-none p-0 m-0 overflow-hidden rounded-[var(--radius-lg)] bg-[var(--color-surface)] shadow-[var(--shadow-card)] divide-y divide-[var(--color-border-light)]">
        {visibleGivers.map((g) => {
          const cannotAfford = creditsOn && balance < 1;
          return (
            <li key={g.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="flex items-center gap-3 min-w-0">
                <Avatar name={g.name} photo={g.photo} />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="font-semibold break-words">{g.name}</span>
                    <VerificationBadge verified={g.verified} />
                  </div>
                  <div className="text-sm break-words">{g.title || "Professional"}</div>
                  <PersonFacts
                    facts={[
                      g.tenure ? `${g.tenure} in role` : null,
                      g.replyTime,
                      g.responseRate !== null && g.responseRate !== undefined ? `${Math.round(g.responseRate * 100)}% answered` : null,
                    ]}
                  />
                </div>
              </div>
              <button
                type="button"
                disabled={!canRequest || cannotAfford || busyId === g.id}
                onClick={() => onRequest(g.id)}
                className="btn btn-primary btn-sm shrink-0"
              >
                {busyId === g.id
                  ? "Sending…"
                  : !canRequest
                    ? "Verify to request"
                    : cannotAfford
                        ? "Need 1 credit"
                        : "Request referral"}
              </button>
            </li>
          );
        })}
      </ul>
      {givers !== null && joiningSoon > 0 && (
        <p className="m-0 text-xs text-[var(--color-text-tertiary)]">
          {joiningSoon} more {joiningSoon === 1 ? "person" : "people"} from {selected.name} {joiningSoon === 1 ? "is" : "are"} joining soon.
        </p>
      )}
    </section>
  );
}

/** Statuses a party can still withdraw from (PRD follow-up: withdraw releases the seeker's slot). */
const WITHDRAWABLE_STATUSES: Req["status"][] = ["requested", "offered", "accepted", "referral_posted"];

function RequestList({
  requests,
  role,
  empty,
  canAccept = false,
  creditsOn = false,
  busyId,
  onAccept,
  onDecline,
  onPost,
  onConfirm,
  onWithdraw,
}: {
  requests: Req[];
  role: "giver" | "seeker";
  empty: string;
  canAccept?: boolean;
  creditsOn?: boolean;
  busyId: string | null;
  onAccept?: (id: string) => Promise<unknown>;
  onDecline?: (id: string) => Promise<unknown>;
  onPost?: (id: string, link: string) => Promise<unknown>;
  onConfirm?: (id: string) => Promise<unknown>;
  onWithdraw?: (id: string) => void;
}) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  if (requests.length === 0) {
    return <p className="text-sm text-[var(--color-text-secondary)]">{empty}</p>;
  }

  return (
    <ul className="flex flex-col gap-3 list-none p-0 m-0">
      {requests.map((r) => {
        const other = role === "giver" ? r.seeker : r.giver;
        const otherName = other?.full_name || "A professional";
        const busy = busyId === r.id;
        return (
          <li key={r.id} className="card flex flex-col gap-3 p-3 sm:p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold break-words">
                    {role === "giver" ? `${otherName} wants a referral` : `Referral from ${otherName}`}
                  </span>
                  <VerificationBadge verified={isWorkEmailFresh(other?.work_email_verified_at)} />
                </div>
                {other?.job_title && (
                  <div className="text-xs text-[var(--color-text-secondary)] break-words">{other.job_title}</div>
                )}
                <div className="text-xs text-[var(--color-text-secondary)] break-words">{r.company}</div>
              </div>
              <span className="shrink-0 text-xs font-semibold text-[var(--color-text-secondary)]">
                {STATUS_TEXT[r.status]}
              </span>
            </div>

            <StatusTracker status={r.status} startLabel="Requested" />
            {role === "giver" && r.status === "accepted" && <PostAcceptChecklist status={r.status} />}

            {onWithdraw && WITHDRAWABLE_STATUSES.includes(r.status) && (
              <button type="button" disabled={busy} onClick={() => onWithdraw(r.id)} className="self-start text-xs font-semibold text-[var(--color-text-secondary)] underline">
                Withdraw
              </button>
            )}

            {role === "giver" && r.status === "requested" && onAccept && onDecline && (
              <div className="flex gap-2">
                <button type="button" disabled={busy || !canAccept} onClick={() => onAccept(r.id)} className="btn btn-primary btn-sm">
                  {busy ? "Working…" : creditsOn ? "Accept (seeker pays 1 credit)" : "Accept"}
                </button>
                <button type="button" disabled={busy} onClick={() => onDecline(r.id)} className="btn btn-sm">
                  Decline
                </button>
              </div>
            )}

            {role === "giver" && r.status === "accepted" && onPost && (
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  value={drafts[r.id] ?? ""}
                  onChange={(e) => setDrafts((d) => ({ ...d, [r.id]: e.target.value }))}
                  placeholder="Paste the referral link or code"
                  maxLength={500}
                  className="input flex-1"
                />
                <button
                  type="button"
                  disabled={busy || !(drafts[r.id] ?? "").trim()}
                  onClick={() => onPost(r.id, drafts[r.id] ?? "")}
                  className="btn btn-primary btn-sm"
                >
                  {busy ? "Posting…" : "Post referral"}
                </button>
              </div>
            )}

            {role === "seeker" && r.status === "referral_posted" && onConfirm && (
              <button type="button" disabled={busy} onClick={() => onConfirm(r.id)} className="btn btn-primary btn-sm self-start">
                {busy ? "Confirming…" : "I received the referral"}
              </button>
            )}

            {r.thread_id && (
              <div className="flex gap-3 text-sm">
                <Link href={`/jobs/chat/${r.thread_id}`} className="font-semibold text-[var(--color-primary)]">
                  Open chat
                </Link>
                {r.referral_link && role === "seeker" && (
                  <span className="truncate text-[var(--color-text-secondary)]">Link: {r.referral_link}</span>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Avatar({ name, photo }: { name: string; photo: string | null }) {
  const [failed, setFailed] = useState(false);
  if (photo && !failed) {
    // eslint-disable-next-line @next/next/no-img-element
    return (
      <img
        src={photo}
        alt=""
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="h-10 w-10 shrink-0 rounded-full object-cover"
      />
    );
  }
  return (
    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--color-primary-subtle)] font-bold text-[var(--color-primary)]">
      {name.charAt(0).toUpperCase()}
    </span>
  );
}

function UsersIcon() {
  return (
    <TabIcon>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.6-3.4 3.2-5.5 6.5-5.5s5.9 2.1 6.5 5.5" />
      <path d="M16 4.6a3.5 3.5 0 010 6.8M18.5 14.7c1.5.7 2.4 2.5 2.7 5.3" />
    </TabIcon>
  );
}

/** Full profile card in a modal: summary and top skills, no name, photo or employer. */
function ProfileModal({
  card,
  onClose,
  onOffer,
}: {
  card: { headline: string; summary: string | null; skills?: string[]; fit?: number | null };
  onClose: () => void;
  onOffer?: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Professional profile"
        className="card flex max-h-[85vh] w-full flex-col gap-3 overflow-y-auto rounded-b-none p-5 sm:max-w-lg sm:rounded-b-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-overline mb-1">Professional</div>
            <div className="text-base font-semibold break-words">{card.headline}</div>
          </div>
          {card.fit !== null && <span className="badge badge-success shrink-0">{card.fit}% fit</span>}
        </div>
        {card.summary ? (
          <p className="m-0 whitespace-pre-line text-sm text-[var(--color-text-secondary)]">{card.summary}</p>
        ) : (
          <p className="m-0 text-sm text-[var(--color-text-tertiary)]">No summary yet.</p>
        )}
        {(card.skills?.length ?? 0) > 0 && (
          <div className="flex flex-wrap gap-1.5">
            <span className="w-full text-xs text-[var(--color-text-tertiary)]">Top skills</span>
            {(card.skills ?? []).map((s) => (
              <span key={s} className="badge badge-neutral">{s}</span>
            ))}
          </div>
        )}
        <p className="m-0 text-xs text-[var(--color-text-tertiary)]">Name, photo, location and employer stay hidden.</p>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="btn btn-secondary btn-sm">Close</button>
          {onOffer && (
            <button type="button" onClick={onOffer} className="btn btn-primary btn-sm">Offer referral</button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Search professionals (open to referrals) by summary, role or skill. Verified givers only. */
function ProfessionalSearch({ verified, onOffered }: { verified: boolean; onOffered: (text: string) => void }) {
  const [query, setQuery] = useState("");
  const [offering, setOffering] = useState<string | null>(null);
  const [offerRole, setOfferRole] = useState("");
  const [offerNote, setOfferNote] = useState("");
  const [offerSending, setOfferSending] = useState(false);
  const [offerError, setOfferError] = useState<string | null>(null);
  const [results, setResults] = useState<PersonResult[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewing, setViewing] = useState<PersonResult | null>(null);
  const term = query.trim();

  useEffect(() => {
    if (!verified || term.length < 2) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/referrals/professionals?q=${encodeURIComponent(term)}`, { cache: "no-store" });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || "Search failed.");
        if (!cancelled) setResults(json.results ?? []);
      } catch (err: unknown) {
        if (!cancelled) setError((err instanceof Error && err.message) || "Search failed.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [term, verified]);

  const sendSearchOffer = async (candidateId: string) => {
    const roleTitle = offerRole.trim();
    if (roleTitle.length < 2 || roleTitle.length > 80) {
      setOfferError("Enter the role you are hiring for (2 to 80 characters).");
      return;
    }
    setOfferSending(true);
    setOfferError(null);
    try {
      const res = await fetch("/api/referrals/offers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ candidateId, roleTitle, note: offerNote }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Could not send the offer.");
      setResults((list) => (list ?? []).filter((c) => c.id !== candidateId));
      setOffering(null);
      setOfferRole("");
      setOfferNote("");
      onOffered("Offer sent. They can accept or decline.");
    } catch (err: unknown) {
      setOfferError((err instanceof Error && err.message) || "Could not send the offer.");
    } finally {
      setOfferSending(false);
    }
  };

  if (!verified) return null;

  return (
    <div className="flex flex-col gap-3">
      <input
        type="search"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          if (e.target.value.trim().length < 2) {
            setResults(null);
            setError(null);
          }
        }}
        placeholder="Search professionals by summary or skill, e.g. payments, Kubernetes"
        className="input w-full min-h-11 sm:min-h-0"
        aria-label="Search professionals by summary or skill"
      />
      {term.length >= 2 && loading && <p className="text-xs text-[var(--color-text-tertiary)]">Searching…</p>}
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      {results !== null && term.length >= 2 && !loading && results.length === 0 && (
        <p className="text-sm text-[var(--color-text-tertiary)]">No open professionals match &quot;{term}&quot;.</p>
      )}
      {results?.map((c: PersonResult) => (
        <div key={c.id} className="card flex flex-col gap-2 p-4">
          <div className="text-sm font-semibold break-words">{c.headline}</div>
          {c.trust && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="badge badge-neutral">{c.trust.label}</span>
              {c.activelyLooking && <span className="badge badge-success">Actively looking</span>}
            </div>
          )}
          <PersonFacts
            facts={[
              c.tenure ? `${c.tenure} in role` : null,
              c.noticePeriod ? NOTICE_TEXT[c.noticePeriod] ?? null : null,
            ]}
          />
          {c.summary && <p className="m-0 line-clamp-3 text-sm text-[var(--color-text-secondary)]">{c.summary}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={() => setViewing(c)} className="btn btn-secondary btn-sm">View profile</button>
            <button
              type="button"
              onClick={() => {
                setOffering(c.id);
                setOfferRole("");
                setOfferNote("");
                setOfferError(null);
              }}
              className="btn btn-secondary btn-sm"
            >
              Offer referral
            </button>
          </div>
        </div>
      ))}
      {offering && (
        <OfferSheet
          title="Offer referral"
          subtitle={results?.find((x) => x.id === offering)?.headline ?? null}
          roleInput={{ value: offerRole, onChange: setOfferRole, placeholder: "Role you are hiring for, e.g. Kubernetes Platform Engineer" }}
          note={offerNote}
          onNoteChange={setOfferNote}
          error={offerError}
          sending={offerSending}
          onCancel={() => setOffering(null)}
          onSend={() => sendSearchOffer(offering)}
        />
      )}
      {viewing && (
        <ProfileModal
          card={viewing}
          onClose={() => setViewing(null)}
          onOffer={() => {
            const id = viewing.id;
            setViewing(null);
            setOffering(id);
            setOfferRole("");
            setOfferNote("");
            setOfferError(null);
          }}
        />
      )}
    </div>
  );
}

/** Giver-side: pick one of my company's open roles, or paste a job description, then see ranked candidates (PRD v2, B1 to B3). */
function CandidateFinder({ verified, onOffered }: { verified: boolean; onOffered: (text: string) => void }) {
  const [roles, setRoles] = useState<OpenRole[] | null>(null);
  const [source, setSource] = useState<string>("paste");
  const [pastedTitle, setPastedTitle] = useState("");
  const [pastedDescription, setPastedDescription] = useState("");
  const [activeRole, setActiveRole] = useState<string | null>(null);
  const [usedDescription, setUsedDescription] = useState(false);
  const [jobUrl, setJobUrl] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<CandidateCard[] | null>(null);
  const [ranking, setRanking] = useState<{ available: boolean; minFit: number | null }>({ available: false, minFit: null });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [viewing, setViewing] = useState<CandidateCard | null>(null);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [giverCompany, setGiverCompany] = useState<string | null>(null);
  const [vouchingId, setVouchingId] = useState<string | null>(null);

  // Vouch for a seeker who shares your past employer (UX review section 11).
  const vouch = async (seekerId: string) => {
    setVouchingId(seekerId);
    setError(null);
    const res = await fetch("/api/referrals/vouch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ seekerId }),
    });
    const json = await res.json().catch(() => ({}));
    setVouchingId(null);
    if (!res.ok) return setError(json.error || "Could not save your vouch.");
    setCandidates((list) => (list ?? []).map((c) => (c.id === seekerId ? { ...c, alreadyVouched: true } : c)));
    onOffered("Thanks. Your vouch helps them stand out.");
  };

  // Offer the role to the top five candidates in one action (UX review item 18).
  const sendBulk = async () => {
    if (!candidates || !activeRole) return;
    const ids = candidates.slice(0, 5).map((c) => c.id);
    setSending(true);
    setError(null);
    const res = await fetch("/api/referrals/offers/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ candidateIds: ids, roleTitle: activeRole, note }),
    });
    const json = await res.json().catch(() => ({}));
    setSending(false);
    if (!res.ok) return setError(json.error || "Could not send the offers.");
    const failed = new Set<string>((json.failed ?? []).map((f: { candidateId: string }) => f.candidateId));
    setCandidates((list) => (list ?? []).filter((c) => !ids.includes(c.id) || failed.has(c.id)));
    setBulkOpen(false);
    setNote("");
    const sent = json.sent ?? 0;
    onOffered(`Sent ${sent} offer${sent === 1 ? "" : "s"}.${failed.size ? ` ${failed.size} could not be sent.` : ""}`);
  };

  // Runs a candidate search. Shared by the form, the role picker and the automatic first load.
  const runSearch = useCallback(async (body: { role: string; jobId?: string; description?: string }) => {
    setError(null);
    setLoading(true);
    setOpenId(null);
    try {
      const res = await fetch("/api/referrals/candidates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Could not load candidates.");
      setCandidates(json.candidates ?? []);
      setGiverCompany(json.giverCompany ?? null);
      setRanking({ available: !!json.rankingAvailable, minFit: json.minFitPercent ?? null });
      setActiveRole(json.roleTitle ?? body.role);
      setUsedDescription(!!json.usedDescription);
      setJobUrl(json.jobUrl ?? null);
    } catch (err: unknown) {
      setError((err instanceof Error && err.message) || "Could not load candidates.");
      setCandidates(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!verified) return;
    fetch("/api/referrals/open-roles", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        // Alphabetical by title, then location, so the dropdown is easy to scan.
        const list: OpenRole[] = [...(j.roles ?? [])].sort(
          (a: OpenRole, b: OpenRole) =>
            (a.title ?? "").localeCompare(b.title ?? "", undefined, { sensitivity: "base" }) ||
            (a.location ?? "").localeCompare(b.location ?? "", undefined, { sensitivity: "base" })
        );
        setRoles(list);
        // Default landing: the first role's candidates load straight away.
        if (list.length > 0) {
          setSource(list[0].id);
          runSearch({ role: list[0].title, jobId: list[0].id });
        }
      })
      .catch(() => setRoles([]));
  }, [verified, runSearch]);

  const search = (e: React.FormEvent) => {
    e.preventDefault();
    const picked = source !== "paste" ? roles?.find((r) => r.id === source) : null;
    if (picked) {
      runSearch({ role: picked.title, jobId: picked.id });
      return;
    }
    const role = pastedTitle.trim();
    if (role.length < 2) {
      setError("Enter the role title.");
      return;
    }
    runSearch({ role, description: pastedDescription.trim() || undefined });
  };

  const sendOffer = async (candidateId: string) => {
    if (!activeRole) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/referrals/offers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ candidateId, roleTitle: activeRole, note }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Could not send the offer.");
      setCandidates((list) => (list ?? []).filter((c) => c.id !== candidateId));
      setOpenId(null);
      setNote("");
      onOffered("Offer sent. They can accept or decline.");
    } catch (err: unknown) {
      setError((err instanceof Error && err.message) || "Could not send the offer.");
    } finally {
      setSending(false);
    }
  };

  if (!verified) {
    return (
      <p className="rounded-lg bg-[var(--color-surface-hover)] px-4 py-3 text-sm text-[var(--color-text-secondary)]">
        Verify your work email to find candidates and offer referrals.
      </p>
    );
  }

  // Show the form only once the company's roles are known, so the input does not flash before the dropdown.
  if (roles === null) {
    return <p className="text-sm text-[var(--color-text-tertiary)]">Loading your company&apos;s roles…</p>;
  }

  const pasting = source === "paste";
  const hasRoles = (roles?.length ?? 0) > 0;

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={search} className="flex flex-col gap-3">
        {hasRoles && (
          <label className="flex flex-col gap-1 text-xs font-semibold text-[var(--color-text-secondary)]">
            Role
            <select
              className="input text-[13px]"
              value={source}
              onChange={(e) => {
                const v = e.target.value;
                setSource(v);
                const picked = v !== "paste" ? roles?.find((r) => r.id === v) : null;
                if (picked) runSearch({ role: picked.title, jobId: picked.id });
              }}
            >
              {roles!.map((r) => (
                <option key={r.id} value={r.id} className="text-[13px]">
                  {r.title}
                  {r.location ? ` · ${r.location}` : ""}
                </option>
              ))}
              <option value="paste">Paste a job description instead</option>
            </select>
          </label>
        )}

        {(pasting || !hasRoles) && (
          <div className="flex flex-col gap-2">
            <input
              className="input"
              value={pastedTitle}
              onChange={(e) => setPastedTitle(e.target.value)}
              placeholder="Role title, e.g. Java Developer"
              maxLength={80}
              aria-label="Role title"
            />
            <textarea
              className="input min-h-[120px]"
              value={pastedDescription}
              onChange={(e) => setPastedDescription(e.target.value)}
              placeholder="Paste the job description (optional, but gives better matches)"
              maxLength={MAX_ROLE_TEXT}
              aria-label="Job description"
            />
          </div>
        )}

        <div className="flex justify-end">
          <button type="submit" disabled={loading} className="btn btn-primary btn-sm">
            {loading ? "Finding…" : "Find candidates"}
          </button>
        </div>
      </form>

      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}

      {candidates === null && !loading && (
        <p className="text-sm text-[var(--color-text-tertiary)]">
          Choose a role to see candidates who are open to referrals. Names and photos stay hidden until they choose to share.
        </p>
      )}

      {candidates !== null && (
        <p className="text-xs text-[var(--color-text-tertiary)]">
          {usedDescription ? "Matched using the job description" : "Matched using the title only"}
          {jobUrl && (
            <>
              {" · "}
              <a href={jobUrl} target="_blank" rel="noreferrer" className="text-[var(--color-primary)] underline">
                View job
              </a>
            </>
          )}
        </p>
      )}

      {candidates !== null && candidates.length === 0 && (
        <div className="flex flex-col gap-1 text-sm text-[var(--color-text-tertiary)]">
          <p className="m-0">
            {ranking.available && ranking.minFit
              ? `No candidates match ${activeRole} at ${ranking.minFit}% fit yet. Check back as more people join.`
              : `No candidates for ${activeRole} yet. Check back as more people join.`}
          </p>
        </div>
      )}

      {candidates !== null && candidates.length > 0 && ranking.available && ranking.minFit && (
        <p className="text-xs text-[var(--color-text-tertiary)]">
          Ranked by fit to {activeRole}. Candidates below {ranking.minFit}% are hidden.
        </p>
      )}

      {candidates && candidates.length > 0 && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => {
              setBulkOpen(true);
              setNote(offerPrefill(activeRole, giverCompany));
              setError(null);
            }}
            className="btn btn-primary btn-sm"
          >
            Offer top {Math.min(5, candidates.length)}
          </button>
        </div>
      )}

      {candidates?.map((c) => (
        <div key={c.id} className="card flex flex-col gap-2 p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-semibold break-words">{c.headline}</div>
            </div>
            {c.fit !== null && (
              <span
                className={`badge shrink-0 ${c.fit >= 80 ? "badge-success" : c.fit >= 60 ? "badge-warning" : "badge-neutral"}`}
                title="Estimated fit to this role"
              >
                {c.fit}% fit
              </span>
            )}
          </div>
          {c.summary && <p className="m-0 line-clamp-3 text-sm text-[var(--color-text-secondary)]">{c.summary}</p>}
          <CandidateSignalsRow
            c={c}
            giverCompany={giverCompany}
            vouching={vouchingId === c.id}
            onVouch={() => vouch(c.id)}
          />
          {c.skills.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-[var(--color-text-tertiary)]">Top skills:</span>
              {c.skills.map((s) => (
                <span key={s} className="badge badge-neutral">
                  {s}
                </span>
              ))}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={() => setViewing(c)} className="btn btn-secondary btn-sm">
              View profile
            </button>
            <button
              type="button"
              onClick={() => {
                setOpenId(c.id);
                setNote(offerPrefill(activeRole, giverCompany));
                setError(null);
              }}
              className="btn btn-secondary btn-sm"
            >
              Offer referral
            </button>
          </div>
        </div>
      ))}
      {bulkOpen && candidates && (
        <OfferSheet
          title={`Offer to the top ${Math.min(5, candidates.length)}`}
          subtitle={`${activeRole ?? "This role"}. Each candidate sees your note. Names stay hidden.`}
          note={note}
          onNoteChange={setNote}
          error={error}
          sending={sending}
          onCancel={() => setBulkOpen(false)}
          onSend={sendBulk}
        />
      )}
      {openId && (
        <OfferSheet
          title="Offer referral"
          subtitle={[candidates?.find((x) => x.id === openId)?.headline, activeRole].filter(Boolean).join(" · ") || null}
          note={note}
          onNoteChange={setNote}
          error={error}
          sending={sending}
          onCancel={() => setOpenId(null)}
          onSend={() => sendOffer(openId)}
        />
      )}
      {viewing && (
        <ProfileModal
          card={viewing}
          onClose={() => setViewing(null)}
          onOffer={() => {
            const id = viewing.id;
            setViewing(null);
            setOpenId(id);
            setNote(offerPrefill(activeRole, giverCompany));
            setError(null);
          }}
        />
      )}
    </div>
  );
}

const NOTICE_TEXT: Record<string, string> = {
  immediate: "Immediate joiner",
  "15": "15 days notice",
  "30": "30 days notice",
  "60": "60 days notice",
  "90": "90 days notice",
};

/** Trust rung, tenure, notice, reply signals, and the shared-history vouch (UX review sections 6, 11, item 19). */
function CandidateSignalsRow({
  c,
  giverCompany,
  vouching,
  onVouch,
}: {
  c: CandidateCard;
  giverCompany: string | null;
  vouching: boolean;
  onVouch: () => void;
}) {
  const s = c.signals;
  const facts = [
    s.tenure ? `${s.tenure} in role` : null,
    s.noticePeriod ? NOTICE_TEXT[s.noticePeriod] ?? null : null,
    s.replyTime,
    s.responseRate !== null ? `${Math.round(s.responseRate * 100)}% of requests answered` : null,
    activeLabel(s.lastActiveAt),
  ].filter(Boolean);
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="badge badge-neutral">{c.trust.label}</span>
        {s.activelyLooking && <span className="badge badge-success">Actively looking</span>}
        {c.sharedHistory && giverCompany && <span className="badge badge-warning">You both worked at {giverCompany}</span>}
      </div>
      {facts.length > 0 && <p className="m-0 text-xs text-[var(--color-text-secondary)]">{facts.join(" · ")}</p>}
      {c.sharedHistory && !c.alreadyVouched && (
        <button type="button" onClick={onVouch} disabled={vouching} className="self-start bg-transparent border-none cursor-pointer p-0 text-xs font-semibold text-[var(--color-primary)] underline">
          {vouching ? "Saving…" : "I worked with them"}
        </button>
      )}
    </div>
  );
}

/** Pre-written offer note the giver can edit before sending (section 6). */
function offerPrefill(role: string | null, company: string | null): string {
  const r = role?.trim() || "this role";
  const c = company ? ` at ${company}` : "";
  return `I think you'd be a strong fit for ${r}${c}. Happy to refer you if you're interested.`;
}

/** "Active today", "Active 3 days ago". Null when older than 30 days or unknown. */
function activeLabel(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (days < 0 || days > 30) return null;
  if (days === 0) return "Active today";
  if (days === 1) return "Active yesterday";
  return `Active ${days} days ago`;
}

/** One muted line of person facts. Renders nothing when there are none. */
function PersonFacts({ facts }: { facts: (string | null | undefined)[] }) {
  const shown = facts.filter((f): f is string => !!f);
  if (shown.length === 0) return null;
  return <p className="m-0 text-xs text-[var(--color-text-secondary)]">{shown.join(" · ")}</p>;
}

/** Progress for one referral: Offered or Requested, Accepted, Submitted, Confirmed (PRD v2, E1). */
function StatusTracker({ status, startLabel }: { status: Req["status"]; startLabel: string }) {
  const steps = [startLabel, "Accepted", "Submitted", "Confirmed"];
  const current = { requested: 0, offered: 0, accepted: 1, referral_posted: 2, completed: 3 }[status as string];
  if (current === undefined) return null; // declined, expired: shown in the status text instead
  return (
    <ol className="m-0 flex list-none items-center gap-1 p-0" aria-label="Referral progress">
      {steps.map((label, i) => {
        const done = i <= current;
        return (
          <li key={label} className="flex min-w-0 flex-1 items-center gap-1 last:flex-none">
            <span
              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                done ? "bg-[var(--color-primary)] text-white" : "bg-[var(--color-surface-hover)] text-[var(--color-text-tertiary)]"
              }`}
            >
              {done ? "✓" : i + 1}
            </span>
            <span className={`truncate text-[11px] ${done ? "font-semibold text-[var(--color-text)]" : "text-[var(--color-text-tertiary)]"}`}>
              {label}
            </span>
            {i < steps.length - 1 && (
              <span className={`mx-1 h-px min-w-2 flex-1 ${i < current ? "bg-[var(--color-primary)]" : "bg-[var(--color-border)]"}`} />
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** Seeker-side: offers from verified givers, to accept or decline (PRD v2, C1 and C2). */
function OfferList({
  offers,
  busyId,
  onRespond,
  onMute,
}: {
  offers: Req[];
  busyId: string | null;
  onRespond: (id: string, action: "accept" | "decline") => void;
  onMute: (id: string, muted: boolean) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-overline m-0">Offers for you</h3>
      {offers.map((o) => (
        <div key={o.id} className="card flex flex-col gap-2 p-4">
          <div className="text-sm font-semibold">
            {o.role_title || "Referral offer"} · {o.company}
          </div>
          <div className="text-xs text-[var(--color-text-secondary)]">
            From {o.giver?.job_title ? `${o.giver.job_title}, ` : ""}a verified professional at {o.company}
          </div>
          {o.note && <p className="m-0 rounded-md bg-[var(--color-surface-secondary)] p-2 text-sm">{o.note}</p>}
          <StatusTracker status={o.status} startLabel="Offered" />
          <div className="flex items-center justify-between gap-2 pt-1">
            <button type="button" onClick={() => onMute(o.id, !o.remindersMuted)} className="text-xs font-semibold text-[var(--color-text-secondary)] underline">
              {o.remindersMuted ? "Turn reminders on" : "Mute reminders"}
            </button>
            <div className="flex gap-2">
            <button
              type="button"
              disabled={busyId === o.id}
              onClick={() => onRespond(o.id, "decline")}
              className="btn btn-secondary btn-sm"
            >
              Decline
            </button>
            <button
              type="button"
              disabled={busyId === o.id}
              onClick={() => onRespond(o.id, "accept")}
              className="btn btn-primary btn-sm"
            >
              Accept
            </button>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Giver-side: offers I sent. The candidate stays anonymous until they accept (PRD v2, C1). */
function OfferSentList({
  offers,
  busyId,
  onPost,
  onMute,
  onWithdraw,
}: {
  offers: Req[];
  busyId: string | null;
  onPost: (id: string, link: string) => Promise<unknown>;
  onMute: (id: string, muted: boolean) => void;
  onWithdraw: (id: string) => void;
}) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-overline m-0">Offers you sent</h3>
      {offers.map((o) => {
        const busy = busyId === o.id;
        return (
          <div key={o.id} className="card flex flex-col gap-3 p-3 sm:p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="font-semibold break-words">{o.role_title || "Referral offer"}</div>
                <div className="text-xs text-[var(--color-text-secondary)]">
                  {o.seeker?.full_name ? o.seeker.full_name : "Anonymous candidate"} · {o.company}
                </div>
              </div>
              <span className="shrink-0 text-xs font-semibold text-[var(--color-text-secondary)]">
                {STATUS_TEXT[o.status]}
              </span>
            </div>
            <StatusTracker status={o.status} startLabel="Offered" />
            <div className="flex flex-wrap gap-3">
              <button type="button" onClick={() => onMute(o.id, !o.remindersMuted)} className="text-xs font-semibold text-[var(--color-text-secondary)] underline">
                {o.remindersMuted ? "Turn reminders on" : "Mute reminders"}
              </button>
              {WITHDRAWABLE_STATUSES.includes(o.status) && (
                <button type="button" onClick={() => onWithdraw(o.id)} className="text-xs font-semibold text-[var(--color-text-secondary)] underline">
                  Withdraw
                </button>
              )}
            </div>
            {o.status === "accepted" && (
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  value={drafts[o.id] ?? ""}
                  onChange={(e) => setDrafts((d) => ({ ...d, [o.id]: e.target.value }))}
                  placeholder="Paste the referral link or code"
                  maxLength={500}
                  className="input flex-1"
                />
                <button
                  type="button"
                  disabled={busy || !(drafts[o.id] ?? "").trim()}
                  onClick={() => onPost(o.id, drafts[o.id] ?? "")}
                  className="btn btn-primary btn-sm"
                >
                  {busy ? "Posting…" : "Post referral"}
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
