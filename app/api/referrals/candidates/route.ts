import { connection, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeCompany, OFFER_EXPIRY_DAYS } from "@/lib/referrals";

const MAX_CANDIDATES = 50;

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

  const roleTitle = (new URL(request.url).searchParams.get("role") ?? "").trim().toLowerCase();

  const { data: people, error } = await supabase
    .from("users")
    .select("id, company, job_title, home_name, tags")
    .eq("open_to_referrals", true)
    .eq("is_active", true)
    .eq("is_blocked", false)
    .neq("id", user.id)
    .limit(500);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Candidates already holding an open offer for this role from this giver are hidden.
  let offeredIds = new Set<string>();
  if (roleTitle) {
    const { data: offered } = await supabase
      .from("referral_requests")
      .select("seeker_id")
      .eq("giver_id", user.id)
      .eq("status", "offered")
      .ilike("role_title", roleTitle);
    offeredIds = new Set((offered ?? []).map((o) => o.seeker_id as string));
  }

  const candidates = (people ?? [])
    .filter((p) => normalizeCompany(p.company) !== myCompany)
    .filter((p) => !offeredIds.has(p.id))
    .slice(0, MAX_CANDIDATES)
    .map((p) => ({
      id: p.id,
      headline: p.job_title || "Professional",
      city: p.home_name || null,
      skills: Array.isArray(p.tags) ? p.tags.slice(0, 3) : [],
    }));

  return NextResponse.json({ candidates, offerExpiryDays: OFFER_EXPIRY_DAYS });
}
