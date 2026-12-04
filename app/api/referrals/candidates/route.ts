import { connection, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeCompany, OFFER_EXPIRY_DAYS } from "@/lib/referrals";
import {
  embedRole,
  fitForCandidate,
  MIN_FIT_PERCENT,
  strengthsFor,
} from "@/lib/referrals-fit";

const MAX_CANDIDATES = 50;
// Candidates scored per request. Each profile embedding is 1,536 numbers, so this also bounds response work.
const MAX_SCORED = 200;

/**
 * Anonymous candidates for a verified giver (PRD v2, B2).
 * Only seekers who turned on "Open to referrals" are listed. Each card has no name, photo or employer.
 * Anyone at the giver's own company is excluded here, on the server, so the rule cannot be bypassed in the UI.
 */
export async function GET(request: Request) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = createAdminClient();
  const { data: me } = await supabase
    .from("users")
    .select("company, work_email_verified_at")
    .eq("id", user.id)
    .single();

  if (!me?.work_email_verified_at) {
    return NextResponse.json({ error: "Verify your work email to find candidates." }, { status: 403 });
  }
  const myCompany = normalizeCompany(me.company);
  if (!myCompany) {
    return NextResponse.json({ error: "Your company must be verified before you can find candidates." }, { status: 403 });
  }

  const roleTitle = (new URL(request.url).searchParams.get("role") ?? "").trim();
  const roleKey = roleTitle.toLowerCase();

  const { data: people, error } = await supabase
    .from("users")
    .select("id, company, job_title, home_name, tags, embedding")
    .eq("open_to_referrals", true)
    .eq("is_active", true)
    .eq("is_blocked", false)
    .neq("id", user.id)
    .limit(MAX_SCORED);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Candidates already holding an open offer for this role from this giver are hidden.
  let offeredIds = new Set<string>();
  if (roleKey) {
    const { data: offered } = await supabase
      .from("referral_requests")
      .select("seeker_id")
      .eq("giver_id", user.id)
      .eq("status", "offered")
      .ilike("role_title", roleKey);
    offeredIds = new Set((offered ?? []).map((o) => o.seeker_id as string));
  }

  // Fit needs a role embedding. Without one (no key, or no role), candidates are listed unranked.
  const roleEmbedding = roleKey ? await embedRole(roleTitle) : null;
  const rankingAvailable = roleEmbedding !== null;

  const scored = (people ?? [])
    .filter((p) => normalizeCompany(p.company) !== myCompany)
    .filter((p) => !offeredIds.has(p.id))
    .map((p) => ({
      id: p.id,
      headline: p.job_title || "Professional",
      city: p.home_name || null,
      skills: strengthsFor(roleTitle, p.tags),
      fit: fitForCandidate(roleEmbedding, p.embedding),
    }))
    // With ranking, hide anyone below the minimum fit. Without it, nothing is hidden.
    .filter((c) => !rankingAvailable || (c.fit !== null && c.fit >= MIN_FIT_PERCENT))
    .sort((a, b) => (b.fit ?? 0) - (a.fit ?? 0))
    .slice(0, MAX_CANDIDATES);

  return NextResponse.json({
    candidates: scored,
    rankingAvailable,
    minFitPercent: rankingAvailable ? MIN_FIT_PERCENT : null,
    offerExpiryDays: OFFER_EXPIRY_DAYS,
  });
}
