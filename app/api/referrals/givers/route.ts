import { publicName, withoutHiddenName } from "@/lib/name-visibility";
import { isWorkEmailFresh } from "@/lib/work-email-freshness";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { getCompanyMembers, getExcludedGiverIds } from "@/lib/referrals";
import { publicPhotoUrl } from "@/lib/photo-visibility";
import { cardSkills } from "@/lib/referrals-card";
import { createAdminClient } from "@/lib/supabase/admin";
import { getGiverSignals, replyTimeLabel, tenureLabel } from "@/lib/referral-signals";

/**
 * Verified professionals at a company who can give a referral (excludes the caller, anyone
 * already working on a referral with them, and recent decliners). Unverified people are not
 * listed; the count is returned so the UI can say how many are still joining.
 */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const sp = new URL(request.url).searchParams;
  const company = sp.get("company") ?? "";
  const includeUnverified = sp.get("all") === "1";
  if (!company.trim()) return NextResponse.json({ error: "company is required" }, { status: 400 });

  const [members, excluded] = await Promise.all([
    getCompanyMembers(company, user.id),
    getExcludedGiverIds(user.id),
  ]);
  const eligible = members.filter((m) => !excluded.has(m.id));
  const verified = eligible.filter((m) => isWorkEmailFresh(m.work_email_verified_at));

  // Person-card facts (UX review section 5, roadmap item 5): tenure and reply behaviour. No employer detail.
  const signals = await getGiverSignals(createAdminClient(), eligible.map((m) => m.id));

  return NextResponse.json({
    givers: (includeUnverified ? eligible : verified).map((m) => {
      const sig = signals.get(m.id);
      return {
        id: m.id,
        name: publicName(m),
        title: m.job_title || null,
        photo: publicPhotoUrl(m),
        verified: isWorkEmailFresh(m.work_email_verified_at),
        summary: withoutHiddenName((m.anonymous_summary ?? "").trim(), m).slice(0, 400) || null,
        skills: cardSkills(m.tags),
        tenure: tenureLabel(m.current_role_started_on),
        replyTime: replyTimeLabel(sig?.medianResponseHours ?? null),
        responseRate: sig?.responseRate ?? null,
      };
    }),
    unverifiedCount: eligible.length - verified.length,
  });
}
