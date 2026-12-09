import { isWorkEmailFresh } from "@/lib/work-email-freshness";
import { connection, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeCompany, OFFER_EXPIRY_DAYS, ROLE_WINDOW_DAYS } from "@/lib/referrals";
import {
  buildRoleText,
  embedRole,
  fitForCandidate,
  MAX_ROLE_TEXT,
  MIN_FIT_PERCENT,
} from "@/lib/referrals-fit";
import { cardSkills, cardSummary } from "@/lib/referrals-card";
import { getCompanyDirectory } from "@/lib/referrals";
import { escapeLike } from "@/lib/supabase/escape-like";

const MAX_CANDIDATES = 50;
// Candidates scored per request. Each profile embedding is 1,536 numbers, so this also bounds response work.
const MAX_SCORED = 200;
// Closest profiles shown when no one reaches the minimum fit.
const NEAREST_COUNT = 3;

/**
 * Anonymous candidates for a verified giver (PRD v2, B2), ranked by fit to a role.
 *
 * Body:
 *   role        required, the role title (2 to 80 characters)
 *   jobId       optional, one of the giver's company's open roles (scraped_jobs). Its description is used.
 *   description optional, a pasted job description, used when no jobId is given
 *
 * Only seekers who turned on "Open to referrals" are listed. Each card has no name, photo or employer.
 * Anyone at the giver's own company is excluded here, on the server, so the rule cannot be bypassed in the UI.
 */
export async function POST(request: Request) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  let roleTitle = typeof body.role === "string" ? body.role.trim() : "";
  const jobId = typeof body.jobId === "string" ? body.jobId : null;
  const pasted = typeof body.description === "string" ? body.description.trim() : "";

  if (roleTitle.length < 2 || roleTitle.length > 80) {
    return NextResponse.json({ error: "Enter the role you are hiring for (2 to 80 characters)." }, { status: 400 });
  }
  if (pasted.length > MAX_ROLE_TEXT) {
    return NextResponse.json({ error: `Keep the job description under ${MAX_ROLE_TEXT} characters.` }, { status: 400 });
  }

  const supabase = createAdminClient();
  const { data: me } = await supabase
    .from("users")
    .select("company, work_email_verified_at")
    .eq("id", user.id)
    .single();

  if (!me || !isWorkEmailFresh(me.work_email_verified_at)) {
    return NextResponse.json({ error: "Verify your work email to find candidates." }, { status: 403 });
  }
  const myCompany = normalizeCompany(me.company);
  if (!myCompany) {
    return NextResponse.json({ error: "Your company must be verified before you can find candidates." }, { status: 403 });
  }

  // Job description: from one of the company's own open roles, or pasted by the giver.
  let description = pasted;
  let jobUrl: string | null = null;
  if (jobId) {
    const { data: job } = await supabase
      .from("scraped_jobs")
      .select("id, title, description, url, company, posted_at")
      .eq("id", jobId)
      .maybeSingle();
    const cutoff = Date.now() - ROLE_WINDOW_DAYS * 24 * 60 * 60 * 1000;
    const recent = !!job?.posted_at && new Date(job.posted_at).getTime() >= cutoff;
    if (!job || normalizeCompany(job.company) !== myCompany || !recent) {
      return NextResponse.json({ error: "That role is not one of your company's open roles." }, { status: 400 });
    }
    roleTitle = (job.title ?? roleTitle).trim();
    description = (job.description ?? "").trim();
    jobUrl = job.url ?? null;
  }

  const roleText = buildRoleText(roleTitle, description);
  const roleKey = roleTitle.toLowerCase();

  const { data: people, error } = await supabase
    .from("users")
    .select("id, company, full_name, job_title, anonymous_summary, tags, referral_embedding")
    .eq("open_to_referrals", true)
    .eq("is_active", true)
    .eq("is_blocked", false)
    .neq("id", user.id)
    .limit(MAX_SCORED);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Candidates already holding an open offer for this role from this giver are hidden.
  const { data: offered } = await supabase
    .from("referral_requests")
    .select("seeker_id")
    .eq("giver_id", user.id)
    .eq("status", "offered")
    .ilike("role_title", escapeLike(roleKey));
  const offeredIds = new Set((offered ?? []).map((o) => o.seeker_id as string));

  // Fit needs a role embedding. Without one (no key), candidates are listed unranked.
  const roleEmbedding = await embedRole(roleText);
  const rankingAvailable = roleEmbedding !== null;

  // Employer and personal names never reach givers: the seeker's own company and name, and every known company.
  const companyNames = (await getCompanyDirectory()).map((c) => c.name);

  const all = (people ?? [])
    .filter((p) => normalizeCompany(p.company) !== myCompany)
    .filter((p) => !offeredIds.has(p.id))
    .map((p) => ({
      id: p.id,
      headline: p.job_title || "Professional",
      summary: cardSummary(p.anonymous_summary, [p.company, p.full_name, ...companyNames]),
      skills: cardSkills(p.tags),
      fit: fitForCandidate(roleEmbedding, p.referral_embedding),
    }));

  const scoredAll = all.filter((c) => c.fit !== null);
  const bestFit = scoredAll.length > 0 ? Math.max(...scoredAll.map((c) => c.fit as number)) : null;
  const unscored = all.length - scoredAll.length;
  // Hidden on purpose: scored below the minimum. With ranking unavailable, nothing is hidden.
  const belowMinimum = rankingAvailable ? scoredAll.filter((c) => (c.fit as number) < MIN_FIT_PERCENT).length : 0;

  const sortedByFit = [...all].sort((a, b) => (b.fit ?? 0) - (a.fit ?? 0));
  const scored = sortedByFit
    .filter((c) => !rankingAvailable || (c.fit !== null && c.fit >= MIN_FIT_PERCENT))
    .slice(0, MAX_CANDIDATES);
  // When nobody reaches the minimum, the closest profiles (below it) are shown for reference.
  const nearest = rankingAvailable
    ? sortedByFit.filter((c) => c.fit !== null).slice(0, NEAREST_COUNT)
    : [];

  return NextResponse.json({
    roleTitle,
    usedDescription: description.length > 0,
    jobUrl,
    candidates: scored,
    nearest,
    rankingAvailable,
    minFitPercent: rankingAvailable ? MIN_FIT_PERCENT : null,
    // Diagnostics for the empty state: how the pool scored.
    pool: { total: all.length, scored: scoredAll.length, unscored, belowMinimum, bestFit },
    offerExpiryDays: OFFER_EXPIRY_DAYS,
  });
}
