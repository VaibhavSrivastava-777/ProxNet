"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { WorkEmailVerification } from "@/components/verification/WorkEmailVerification";
import { VerificationBadge } from "@/components/verification/VerificationBadge";
import { ReferralSearch } from "@/components/referrals/ReferralSearch";

type Company = { key: string; name: string; count: number; verifiedCount: number; logoUrl: string | null };
type Giver = { id: string; name: string; title: string | null; photo: string | null; verified: boolean };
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
  status: "requested" | "declined" | "accepted" | "referral_posted" | "completed" | "expired";
  thread_id: string | null;
  referral_link: string | null;
  created_at: string;
  seeker: Person;
  giver: Person;
};
type Hub = { balance: number; verified: boolean; creditCost: number; asSeeker: Req[]; asGiver: Req[] };
type Tab = "find" | "activity";
type ActivitySection = "for-you" | "sent";
type Notice = { kind: "ok" | "err"; text: string };

const STATUS_TEXT: Record<Req["status"], string> = {
  requested: "Waiting for a response",
  declined: "Declined",
  accepted: "Accepted. Chat is open.",
  referral_posted: "Referral posted. Confirm once you have it.",
  completed: "Completed",
  expired: "Expired. Credit refunded.",
};

export function ReferralHub() {
  const [tab, setTab] = useState<Tab>("find");
  const [activitySection, setActivitySection] = useState<ActivitySection>("for-you");
  const [hub, setHub] = useState<Hub | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  // Lives here (not in FindReferral) so switching tabs does not reload it.
  const [companies, setCompanies] = useState<Company[] | null>(null);
  const [selectedCompany, setSelectedCompany] = useState<Company | null>(null);
  // On by default: only verified professionals are shown in Find a referral.
  const [verifiedOnly, setVerifiedOnly] = useState(true);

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

  const incoming = (hub?.asGiver ?? []).filter(
    (r) => r.status !== "declined" && r.status !== "completed" && r.status !== "expired"
  );
  const pendingIncoming = incoming.filter((r) => r.status === "requested").length;
  // Credits are off by default (PRD v2, section 7); the copy only mentions them when the server charges.
  const creditsOn = (hub?.creditCost ?? 0) > 0;

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <header className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-h2 m-0 max-sm:text-lg">Referrals</h1>
          <p className="text-caption m-0 max-sm:hidden">
            Ask a professional at your target company. You pay 1 credit only when they accept.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Link href="/analyze" className="rounded-full px-3 py-1 text-sm font-semibold text-[var(--color-primary)] no-underline hover:bg-[var(--color-surface-hover)]">
            Check job fit
          </Link>
          <div className="rounded-full bg-[var(--color-primary-subtle)] px-3 py-1 text-sm font-bold text-[var(--color-primary)]">
            {hub ? `${hub.balance} credits` : ""}
          </div>
        </div>
      </header>

      {hub && !hub.verified && (
        <p className="m-0 rounded-lg bg-[var(--color-accent-subtle)] px-4 py-2 text-sm">
          Verify your work email to give referrals. You can still request them.
        </p>
      )}

      <WorkEmailVerification />

      <nav
        className="sticky top-0 z-10 -mx-4 bg-[var(--color-bg)] px-4 pb-2 pt-1 sm:static sm:mx-0 sm:bg-transparent sm:p-0 sm:border-b sm:border-[var(--color-border-light)] sm:pb-2"
        aria-label="Referral sections"
      >
        <div className="flex gap-1 rounded-xl bg-[var(--color-surface-hover)] p-1 sm:gap-1.5 sm:rounded-none sm:bg-transparent sm:p-0">
          <TabButton active={tab === "find"} onClick={() => setTab("find")} icon={<SearchIcon />}>
            <span className="hidden sm:inline">Find a referral</span>
            <span className="sm:hidden">Find</span>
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

      {notice && (
        <div
          role="status"
          className={`rounded-lg px-4 py-2 text-sm ${
            notice.kind === "ok"
              ? "bg-[var(--color-primary-subtle)] text-[var(--color-primary)]"
              : "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300"
          }`}
        >
          {notice.text}
        </div>
      )}

      {tab === "find" && (
        <FindReferral
          balance={hub?.balance ?? 0}
          canRequest={true}
          busyId={busyId}
          companies={companies}
          selected={selectedCompany}
          onSelect={setSelectedCompany}
          verifiedOnly={verifiedOnly}
          onVerifiedOnlyChange={setVerifiedOnly}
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
            <RequestList
              empty="No requests for you right now."
              requests={incoming}
              role="giver"
              canAccept={!!hub?.verified}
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
            />
          ) : (
            <RequestList
              empty="You have not asked for any referrals yet."
              requests={hub?.asSeeker ?? []}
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
            />
          )}
        </div>
      )}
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
function FindReferral(props: FindProps & { verifiedOnly: boolean; onVerifiedOnlyChange: (v: boolean) => void }) {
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
      <VerifiedToggle checked={props.verifiedOnly} onChange={props.onVerifiedOnlyChange} />
      {!searching && <CompanyBrowse {...props} />}
    </div>
  );
}

/** Switch that limits results to verified professionals. */
function VerifiedToggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] bg-[var(--color-surface)] px-4 py-2.5 shadow-[var(--shadow-card)]">
      <div className="min-w-0">
        <div id="verified-only-label" className="text-sm font-semibold">Verified only</div>
        <div className="text-xs text-[var(--color-text-secondary)] max-sm:hidden">
          Hide professionals who have not verified their work email.
        </div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby="verified-only-label"
        onClick={() => onChange(!checked)}
        className={`toggle-track shrink-0 ${checked ? "active" : ""}`}
      >
        <span className="toggle-thumb" />
      </button>
    </div>
  );
}

function CompanyBrowse({
  balance,
  canRequest,
  busyId,
  companies,
  selected,
  onSelect,
  onRequest,
  verifiedOnly,
}: {
  balance: number;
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
  const visibleGivers = (givers ?? []).filter((g) => !verifiedOnly || g.verified);

  useEffect(() => {
    if (!selected) return;
    setGivers(null);
    fetch(`/api/referrals/givers?company=${encodeURIComponent(selected.name)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setGivers(j.givers ?? []))
      .catch(() => setGivers([]));
  }, [selected]);

  if (!selected) {
    if (companies === null) return <p className="text-sm text-[var(--color-text-secondary)]">Loading companies…</p>;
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

      {givers === null && <p className="text-sm text-[var(--color-text-secondary)]">Loading professionals…</p>}
      {givers !== null && givers.length === 0 && (
        <p className="text-sm text-[var(--color-text-secondary)]">No one from {selected.name} has joined yet.</p>
      )}
      {givers !== null && givers.length > 0 && visibleGivers.length === 0 && (
        <p className="text-sm text-[var(--color-text-secondary)]">No verified professionals at {selected.name} yet.</p>
      )}

      <ul className="flex flex-col list-none p-0 m-0 overflow-hidden rounded-[var(--radius-lg)] bg-[var(--color-surface)] shadow-[var(--shadow-card)] divide-y divide-[var(--color-border-light)]">
        {visibleGivers.map((g) => {
          const cannotAfford = balance < 1;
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
                </div>
              </div>
              <button
                type="button"
                disabled={!canRequest || !g.verified || cannotAfford || busyId === g.id}
                onClick={() => onRequest(g.id)}
                className="btn btn-primary btn-sm shrink-0"
              >
                {busyId === g.id
                  ? "Sending…"
                  : !canRequest
                    ? "Verify to request"
                    : !g.verified
                      ? "Not verified yet"
                      : cannotAfford
                        ? "Need 1 credit"
                        : "Request referral"}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function RequestList({
  requests,
  role,
  empty,
  canAccept = false,
  busyId,
  onAccept,
  onDecline,
  onPost,
  onConfirm,
}: {
  requests: Req[];
  role: "giver" | "seeker";
  empty: string;
  canAccept?: boolean;
  busyId: string | null;
  onAccept?: (id: string) => Promise<unknown>;
  onDecline?: (id: string) => Promise<unknown>;
  onPost?: (id: string, link: string) => Promise<unknown>;
  onConfirm?: (id: string) => Promise<unknown>;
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
                  <VerificationBadge verified={!!other?.work_email_verified_at} />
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

            {role === "giver" && r.status === "requested" && onAccept && onDecline && (
              <div className="flex gap-2">
                <button type="button" disabled={busy || !canAccept} onClick={() => onAccept(r.id)} className="btn btn-primary btn-sm">
                  {busy ? "Working…" : "Accept (seeker pays 1 credit)"}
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

function CompanyLogo({ name, logoUrl }: { name: string; logoUrl: string | null }) {
  if (logoUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return (
      <img
        src={logoUrl}
        alt={`${name} logo`}
        referrerPolicy="no-referrer"
        className="h-12 w-12 rounded-lg object-contain bg-white"
      />
    );
  }
  return (
    <span className="flex h-12 w-12 items-center justify-center rounded-lg bg-[var(--color-primary-subtle)] text-lg font-bold text-[var(--color-primary)]">
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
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
