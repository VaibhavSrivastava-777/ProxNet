import { SupabaseClient } from "@supabase/supabase-js";
import { WORK_EMAIL_REVERIFY_DAYS } from "./work-email-freshness";

export type StuckStage = "requested" | "offered" | "accepted" | "referral_posted";

export interface DailyDigestReport {
  dateStr: string; // e.g., "Tuesday, Sep 22, 2026"
  period: {
    startIstIso: string;
    endIstIso: string;
    startUtcIso: string;
    endUtcIso: string;
  };
  /** Referral events that happened in the previous IST day. */
  funnel: {
    requestsSent: number; // seeker-initiated requests created
    offersSent: number; // giver-initiated offers created
    accepted: number;
    referralsPosted: number;
    completed: number;
  };
  /** Referrals open right now, by stage. */
  open: { requested: number; offered: number; accepted: number; referralPosted: number };
  /** Referrals that have waited too long in a stage. waitingOn is the person who has to act. */
  stuck: {
    total: number;
    items: Array<{ stage: StuckStage; role: string; company: string; waitingDays: number; waitingOn: "professional" | "candidate" }>;
  };
  /** Last 30 days, by when the referral was created. Null when there is nothing to measure. */
  health: {
    created30d: number;
    acceptedShare: number | null; // percent of referrals that reached accepted
    completedShare: number | null; // percent of accepted referrals that were confirmed
    avgHoursToAccept: number | null;
  };
  /** People who can refer: verified work email, still fresh. */
  supply: {
    verifiedGivers: number;
    newlyVerified: number;
    openToReferrals: number;
    companiesCovered: number;
    openRoles: number; // postings from the last 30 days at covered companies
  };
  /** Companies members asked about ("Notify me") that have no verified professional yet. */
  coverageGaps: Array<{ company: string; interested: number }>;
  /** Work-email verification over the last 7 days, in people. Null until the onboarding_events table exists. */
  verification: {
    saw: number;
    startedTyping: number;
    codeSent: number;
    confirmed: number;
    skipped: number;
    problems: Array<{ label: string; people: number }>;
  } | null;
  members: {
    newSignups: number;
    newSignupList: Array<{ name: string; title: string; company: string }>;
  };
  /** Scraper problems, for companies that have a verified professional only. */
  scraperFailures: Array<{ company: string; provider: string; notes: string }>;
}

/**
 * Calculates start and end timestamps for the previous calendar day in IST (UTC+05:30)
 */
export function getPreviousDayIstBounds(referenceDate = new Date()): {
  dateStr: string;
  startIstIso: string;
  endIstIso: string;
  startUtcIso: string;
  endUtcIso: string;
} {
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const nowIst = new Date(referenceDate.getTime() + istOffsetMs);

  // Yesterday in IST
  const yesterdayIst = new Date(nowIst);
  yesterdayIst.setUTCDate(yesterdayIst.getUTCDate() - 1);

  const yYear = yesterdayIst.getUTCFullYear();
  const yMonth = yesterdayIst.getUTCMonth();
  const yDate = yesterdayIst.getUTCDate();

  // 00:00:00.000 IST
  const startUtc = new Date(Date.UTC(yYear, yMonth, yDate, 0, 0, 0, 0) - istOffsetMs);
  // 23:59:59.999 IST
  const endUtc = new Date(Date.UTC(yYear, yMonth, yDate, 23, 59, 59, 999) - istOffsetMs);

  const monthNames = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
  ];
  const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const dateStr = `${dayNames[yesterdayIst.getUTCDay()]}, ${monthNames[yMonth]} ${yDate}, ${yYear}`;

  return {
    dateStr,
    startIstIso: new Date(Date.UTC(yYear, yMonth, yDate, 0, 0, 0, 0)).toISOString().replace("Z", "+05:30"),
    endIstIso: new Date(Date.UTC(yYear, yMonth, yDate, 23, 59, 59, 999)).toISOString().replace("Z", "+05:30"),
    startUtcIso: startUtc.toISOString(),
    endUtcIso: endUtc.toISOString(),
  };
}

const PROBLEM_LABEL: Record<string, string> = {
  personal_email: "Typed a personal email",
  invalid: "Typed an invalid address",
  wrong_domain: "Used a different company's address",
  taken: "Address already used by another account",
  rate_limited: "Asked for too many codes",
  send_failed: "The code email could not be sent",
  wrong_code: "Entered a wrong code",
  too_many_attempts: "Ran out of attempts",
  expired: "Code expired",
  company_mismatch: "Company name refused",
  no_code_entered: "Code sent, never entered",
};

/** Counts people, not events, so someone who retries is counted once per step. */
export function summariseVerification(rows: Array<{ user_id: string; step: string; detail: string | null }>): NonNullable<DailyDigestReport["verification"]> {
  const people = (...steps: string[]) => new Set(rows.filter((r) => steps.includes(r.step)).map((r) => r.user_id));
  const confirmed = people("email_confirmed");
  const codeSent = people("code_sent");
  const problems = new Map<string, Set<string>>();
  const add = (key: string, userId: string) => problems.set(key, (problems.get(key) ?? new Set()).add(userId));
  for (const r of rows) if (r.step.endsWith("_failed")) add(r.detail ?? "other", r.user_id);
  for (const id of codeSent) if (!confirmed.has(id) && !rows.some((r) => r.user_id === id && r.step === "confirm_failed")) add("no_code_entered", id);
  return {
    saw: new Set([...people("verify_seen", "verify_typing"), ...codeSent, ...confirmed]).size,
    startedTyping: new Set([...people("verify_typing", "code_failed"), ...codeSent, ...confirmed]).size,
    codeSent: new Set([...codeSent, ...confirmed]).size,
    confirmed: confirmed.size,
    skipped: [...people("verify_skipped")].filter((id) => !confirmed.has(id)).length,
    problems: [...problems.entries()]
      .map(([k, ids]) => ({ label: PROBLEM_LABEL[k] ?? "Another problem", people: ids.size }))
      .sort((a, b) => b.people - a.people)
      .slice(0, 5),
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;
const STUCK_AFTER_DAYS: Record<StuckStage, number> = { requested: 3, offered: 3, accepted: 5, referral_posted: 3 };
const key = (name: string | null | undefined) => (name ?? "").trim().toLowerCase();
const pct = (num: number, den: number) => (den > 0 ? Math.round((num / den) * 100) : null);

/**
 * Gathers the previous day's referral metrics: the funnel, what is stuck, how healthy the pipeline is,
 * who can refer, and where members want referrals but nobody can give them yet.
 */
export async function generateDailyAdminDigestData(
  supabase: SupabaseClient,
  referenceDate = new Date()
): Promise<DailyDigestReport> {
  const bounds = getPreviousDayIstBounds(referenceDate);
  const { startUtcIso, endUtcIso } = bounds;
  const now = referenceDate.getTime();
  const since30 = new Date(now - 30 * DAY_MS).toISOString();
  const freshCutoff = new Date(now - WORK_EMAIL_REVERIFY_DAYS * DAY_MS).toISOString();
  const inDay = (iso: string | null | undefined) => !!iso && iso >= startUtcIso && iso <= endUtcIso;

  // 1. REFERRAL REQUESTS: everything open, plus anything created in the last 30 days.
  const cols = "status, direction, company, role_title, created_at, accepted_at, posted_at, completed_at";
  const [{ data: openRows }, { data: recentRows }] = await Promise.all([
    supabase.from("referral_requests").select(cols).in("status", ["requested", "offered", "accepted", "referral_posted"]).limit(5000),
    supabase.from("referral_requests").select(cols).gte("created_at", since30).limit(10000),
  ]);
  type Row = {
    status: string;
    direction: string | null;
    company: string;
    role_title: string | null;
    created_at: string;
    accepted_at: string | null;
    posted_at: string | null;
    completed_at: string | null;
  };
  const openList = (openRows ?? []) as Row[];
  const recent = (recentRows ?? []) as Row[];

  // Yesterday's events. Rows older than 30 days can still have been accepted or completed yesterday.
  const { data: touchedRows } = await supabase
    .from("referral_requests")
    .select(cols)
    .or(
      `and(accepted_at.gte.${startUtcIso},accepted_at.lte.${endUtcIso}),and(posted_at.gte.${startUtcIso},posted_at.lte.${endUtcIso}),and(completed_at.gte.${startUtcIso},completed_at.lte.${endUtcIso})`
    )
    .limit(5000);
  const touched = (touchedRows ?? []) as Row[];

  const funnel = {
    requestsSent: recent.filter((r) => r.direction !== "giver_initiated" && inDay(r.created_at)).length,
    offersSent: recent.filter((r) => r.direction === "giver_initiated" && inDay(r.created_at)).length,
    accepted: touched.filter((r) => inDay(r.accepted_at)).length,
    referralsPosted: touched.filter((r) => inDay(r.posted_at)).length,
    completed: touched.filter((r) => inDay(r.completed_at)).length,
  };

  const open = {
    requested: openList.filter((r) => r.status === "requested").length,
    offered: openList.filter((r) => r.status === "offered").length,
    accepted: openList.filter((r) => r.status === "accepted").length,
    referralPosted: openList.filter((r) => r.status === "referral_posted").length,
  };

  // 2. STUCK: waiting longer than the reminder schedule expects. Longest wait first.
  const stuckAll = openList
    .map((r) => {
      const stage = r.status as StuckStage;
      const since = stage === "accepted" ? r.accepted_at ?? r.created_at : stage === "referral_posted" ? r.posted_at ?? r.created_at : r.created_at;
      const waitingDays = Math.floor((now - new Date(since).getTime()) / DAY_MS);
      const waitingOn: "professional" | "candidate" =
        stage === "offered" || stage === "referral_posted" ? "candidate" : "professional";
      return { stage, role: r.role_title?.trim() || "a role", company: r.company, waitingDays, waitingOn };
    })
    .filter((r) => r.waitingDays >= STUCK_AFTER_DAYS[r.stage])
    .sort((a, b) => b.waitingDays - a.waitingDays);

  // 3. PIPELINE HEALTH over 30 days.
  const considered = recent.filter((r) => r.status !== "withdrawn");
  const acceptedRows = considered.filter((r) => !!r.accepted_at);
  const hoursToAccept = acceptedRows.map((r) => (new Date(r.accepted_at as string).getTime() - new Date(r.created_at).getTime()) / 3600000);
  const health = {
    created30d: considered.length,
    acceptedShare: pct(acceptedRows.length, considered.length),
    completedShare: pct(acceptedRows.filter((r) => r.status === "completed").length, acceptedRows.length),
    avgHoursToAccept: hoursToAccept.length ? Math.round(hoursToAccept.reduce((a, b) => a + b, 0) / hoursToAccept.length) : null,
  };

  // 4. SUPPLY: professionals with a fresh work-email verification.
  const { data: givers } = await supabase
    .from("users")
    .select("company, work_email_verified_at, open_to_referrals")
    .eq("is_active", true)
    .eq("is_blocked", false)
    .not("company", "is", null)
    .gte("work_email_verified_at", freshCutoff)
    .limit(20000);
  const coveredKeys = new Set<string>();
  for (const g of givers ?? []) if (key(g.company as string)) coveredKeys.add(key(g.company as string));

  const { data: recentJobs } = await supabase
    .from("scraped_jobs")
    .select("company")
    .gte("posted_at", since30)
    .limit(50000);
  const openRoles = (recentJobs ?? []).filter((j) => coveredKeys.has(key(j.company as string))).length;

  const supply = {
    verifiedGivers: (givers ?? []).length,
    newlyVerified: (givers ?? []).filter((g) => inDay(g.work_email_verified_at as string)).length,
    openToReferrals: (givers ?? []).filter((g) => g.open_to_referrals).length,
    companiesCovered: coveredKeys.size,
    openRoles,
  };

  // 5. COVERAGE GAPS: companies members asked about that still have nobody who can refer.
  const { data: interest } = await supabase.from("company_interest").select("company_key, company").limit(10000);
  const gapAgg = new Map<string, { company: string; interested: number }>();
  for (const i of interest ?? []) {
    const k = key(i.company_key as string);
    if (!k || coveredKeys.has(k)) continue;
    const agg = gapAgg.get(k) ?? { company: (i.company as string) || k, interested: 0 };
    agg.interested += 1;
    gapAgg.set(k, agg);
  }
  const coverageGaps = Array.from(gapAgg.values()).sort((a, b) => b.interested - a.interested).slice(0, 5);

  // 5b. VERIFICATION: where people stop, over 7 days (one day is too few people to read).
  const { data: steps, error: stepsErr } = await supabase
    .from("onboarding_events")
    .select("user_id, step, detail")
    .gte("created_at", new Date(now - 7 * DAY_MS).toISOString())
    .order("created_at", { ascending: false })
    .limit(20000);
  const verification = stepsErr ? null : summariseVerification(steps ?? []);

  // 6. MEMBERS: new signups yesterday.
  const { data: signups } = await supabase
    .from("users")
    .select("full_name, company, job_title")
    .eq("is_active", true)
    .gte("created_at", startUtcIso)
    .lte("created_at", endUtcIso)
    .limit(500);

  // 7. SCRAPER FAILURES: only where a verified professional could act on the roles.
  const { data: atsConfigs } = await supabase.from("company_ats_config").select("company_name, provider, scrape_notes");
  const scraperFailures = (atsConfigs ?? [])
    .filter((c) => coveredKeys.has(key(c.company_name as string)))
    .filter((c) => {
      const notes = ((c.scrape_notes as string) || "").toLowerCase();
      return notes.includes("fail") || notes.includes("error") || c.provider === "error";
    })
    .map((c) => ({
      company: c.company_name as string,
      provider: c.provider as string,
      notes: ((c.scrape_notes as string) || "").slice(0, 100),
    }))
    .slice(0, 5);

  return {
    dateStr: bounds.dateStr,
    period: bounds,
    funnel,
    open,
    stuck: { total: stuckAll.length, items: stuckAll.slice(0, 8) },
    health,
    supply,
    coverageGaps,
    verification,
    members: {
      newSignups: (signups ?? []).length,
      newSignupList: (signups ?? []).slice(0, 8).map((u) => ({
        name: (u.full_name as string) || "Member",
        title: (u.job_title as string) || "",
        company: (u.company as string) || "",
      })),
    },
    scraperFailures,
  };
}
