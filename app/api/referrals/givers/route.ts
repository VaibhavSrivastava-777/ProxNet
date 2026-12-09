import { isWorkEmailFresh } from "@/lib/work-email-freshness";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { getCompanyMembers, getExcludedGiverIds } from "@/lib/referrals";
import { publicPhotoUrl } from "@/lib/photo-visibility";

/**
 * Verified professionals at a company who can give a referral (excludes the caller, anyone
 * already working on a referral with them, and recent decliners). Unverified people are not
 * listed; the count is returned so the UI can say how many are still joining.
 */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const company = new URL(request.url).searchParams.get("company") ?? "";
  if (!company.trim()) return NextResponse.json({ error: "company is required" }, { status: 400 });

  const [members, excluded] = await Promise.all([
    getCompanyMembers(company, user.id),
    getExcludedGiverIds(user.id),
  ]);
  const eligible = members.filter((m) => !excluded.has(m.id));
  const verified = eligible.filter((m) => isWorkEmailFresh(m.work_email_verified_at));

  return NextResponse.json({
    givers: verified.map((m) => ({
      id: m.id,
      name: m.full_name || "Professional",
      title: m.job_title || null,
      photo: publicPhotoUrl(m),
      verified: true,
    })),
    unverifiedCount: eligible.length - verified.length,
  });
}
