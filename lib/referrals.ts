import { isWorkEmailFresh } from "@/lib/work-email-freshness";
/**
 * Referral requests: shared helpers.
 *
 * Flow (credits only; Razorpay payments and timers come in a later change):
 *   1. Seeker requests a referral from one professional at a company (no charge).
 *   2. That professional accepts -> seeker is charged 1 credit and a chat opens.
 *   3. Professional posts the referral link in the chat.
 *   4. Seeker confirms receipt -> professional earns 1 credit.
 *   Professional may decline at step 2 (no charge).
 */
import { createAdminClient } from "@/lib/supabase/admin";
import { sendNotification } from "@/lib/notifications";

/**
 * Referral credits are off by default (PRD v2, section 7): referrals are free for both sides
 * and the giver earns nothing. Set REFERRAL_CREDITS_ENABLED=true to restore the 1-credit flow.
 */
export const REFERRAL_CREDITS_ENABLED = process.env.REFERRAL_CREDITS_ENABLED === "true";
export const REFERRAL_CREDIT_COST = REFERRAL_CREDITS_ENABLED ? 1 : 0;

/** Giver-initiated offers (PRD v2, B3 and C3). Values are proposed defaults, adjustable here. */
export const OFFER_DAILY_CAP = 10;
export const OFFER_PENDING_CAP_PER_SEEKER = 5;
export const OFFER_EXPIRY_DAYS = 7;
export const OFFER_NOTE_MAX = 200;

/** Only scraped postings from this many days back are offered as roles (PRD v2, B1). */
export const ROLE_WINDOW_DAYS = 30;

export function normalizeCompany(name: string | null | undefined): string {
  return (name ?? "").trim().toLowerCase();
}

/** Active professionals at a company, excluding one user (usually the seeker). */
export async function getCompanyMembers(company: string, excludeUserId?: string, limit = 200) {
  const supabase = createAdminClient();
  const key = normalizeCompany(company);
  if (!key) return [];

  const { data, error } = await supabase
    .from("users")
    .select("id, full_name, job_title, company, profile_photo_url, visibility, work_email_verified_at, employment_status, current_role_started_on, anonymous_summary, tags")
    .eq("is_active", true)
    .eq("is_blocked", false)
    .not("company", "is", null)
    .limit(2000);

  if (error) throw error;

  // Between-jobs professionals are never givers for their former company (PRD H3).
  return (data ?? [])
    .filter((u) => normalizeCompany(u.company) === key && u.id !== excludeUserId && u.employment_status !== "between_jobs")
    .slice(0, limit);
}

/** Company list with headcount and optional logo. */
export async function getCompanyDirectory() {
  const supabase = createAdminClient();

  const { data: users, error } = await supabase
    .from("users")
    .select("company, work_email_verified_at, employment_status")
    .eq("is_active", true)
    .eq("is_blocked", false)
    .not("company", "is", null)
    .limit(10000);
  if (error) throw error;

  const counts = new Map<string, { name: string; count: number; verifiedCount: number }>();
  for (const u of users ?? []) {
    if (u.employment_status === "between_jobs") continue;
    const key = normalizeCompany(u.company);
    if (!key) continue;
    const verified = isWorkEmailFresh(u.work_email_verified_at) ? 1 : 0;
    const existing = counts.get(key);
    if (existing) {
      existing.count += 1;
      existing.verifiedCount += verified;
    } else {
      counts.set(key, { name: (u.company ?? "").trim(), count: 1, verifiedCount: verified });
    }
  }

  // Domain: the company's verified domain (from work-email verification), shown as plain text.
  const { data: domains } = await supabase.from("companies").select("name_key, domain");
  const domainByKey = new Map(
    (domains ?? []).map((c) => [c.name_key as string, (c.domain as string | null)?.trim().toLowerCase() || null] as const)
  );

  return Array.from(counts.entries())
    .map(([key, v]) => ({
      key,
      name: v.name,
      count: v.count,
      verifiedCount: v.verifiedCount,
      domain: domainByKey.get(key) ?? null,
    }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** Creates the chat thread for an accepted request, reusing the existing jobs chat tables. */
export async function createReferralThread(params: {
  seekerId: string;
  giverId: string;
  company: string;
  /** The seeker's own first message, shown before the referrer's greeting. */
  opening?: string | null;
}): Promise<string> {
  const supabase = createAdminClient();

  const { data: people, error: peopleErr } = await supabase
    .from("users")
    .select("id, full_name, job_title")
    .in("id", [params.seekerId, params.giverId]);
  if (peopleErr) throw peopleErr;

  const seeker = people?.find((p) => p.id === params.seekerId);
  const giver = people?.find((p) => p.id === params.giverId);
  const role = giver?.job_title || "Professional";

  // The jobs chat schema links a thread to two job posts (one per side).
  const { data: giverPost, error: gpErr } = await supabase
    .from("job_posts")
    .insert({
      user_id: params.giverId,
      creator_id: params.giverId,
      type: "giver",
      role,
      company: params.company,
      experience_years: 0,
      skills: "",
      status: "implicit",
      is_public: false,
    })
    .select("id")
    .single();
  if (gpErr) throw gpErr;

  const { data: seekerPost, error: spErr } = await supabase
    .from("job_posts")
    .insert({
      user_id: params.seekerId,
      creator_id: params.seekerId,
      type: "seeker",
      role: seeker?.job_title || "Professional",
      company: params.company,
      experience_years: 0,
      skills: "",
      status: "implicit",
      is_public: false,
    })
    .select("id")
    .single();
  if (spErr) throw spErr;

  const { data: thread, error: threadErr } = await supabase
    .from("job_threads")
    .insert({ post_id: giverPost.id, responder_post_id: seekerPost.id, status: "active" })
    .select("id")
    .single();
  if (threadErr) throw threadErr;

  const { error: partErr } = await supabase.from("job_participants").insert([
    { thread_id: thread.id, user_id: params.giverId, alias: giver?.full_name || "Referrer" },
    { thread_id: thread.id, user_id: params.seekerId, alias: seeker?.full_name || "Candidate" },
  ]);
  if (partErr) throw partErr;

  if (params.opening) {
    const { error: openingErr } = await supabase
      .from("job_messages")
      .insert({ thread_id: thread.id, sender_id: params.seekerId, body: params.opening });
    if (openingErr) throw openingErr;
  }

  const { error: msgErr } = await supabase.from("job_messages").insert({
    thread_id: thread.id,
    sender_id: params.giverId,
    body:
      `Hi ${seeker?.full_name || ""}! I accepted your referral request for ${params.company}. ` +
      `Once I've submitted the referral, I'll post the link here. Please confirm when you receive it.`,
  });
  if (msgErr) throw msgErr;

  return thread.id as string;
}

/** Best-effort notification; never throws into the request flow. */
export async function notify(userId: string, title: string, body: string, url: string) {
  try {
    await sendNotification(userId, { title, body, url, data: { type: "referral" } });
  } catch (err) {
    console.error("Referral notification failed:", err);
  }
}

/** A referral with this professional is still waiting on them. Once the link is posted, the seeker can ask again. */
const ACTIVE_REFERRAL_STATUSES = ["requested", "offered", "accepted"];
/** Days a professional who declined the seeker stays out of the seeker's lists. */
export const DECLINE_COOLDOWN_DAYS = 30;

/**
 * Professionals to leave out of the seeker's lists for now: anyone still working on a referral with
 * them, and anyone who declined them within the cooldown. Declines have no timestamp of their
 * own, so the request's created_at is used.
 */
export async function getExcludedGiverIds(seekerId: string): Promise<Set<string>> {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("referral_requests")
    .select("giver_id, status, created_at")
    .eq("seeker_id", seekerId)
    .limit(1000);
  if (error) throw error;

  const cutoff = Date.now() - DECLINE_COOLDOWN_DAYS * 24 * 60 * 60 * 1000;
  const excluded = new Set<string>();
  for (const r of data ?? []) {
    if (!r.giver_id) continue;
    if (ACTIVE_REFERRAL_STATUSES.includes(r.status)) {
      excluded.add(r.giver_id);
    } else if (r.status === "declined" && new Date(r.created_at).getTime() >= cutoff) {
      excluded.add(r.giver_id);
    }
  }
  return excluded;
}
