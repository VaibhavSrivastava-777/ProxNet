import { publicName } from "@/lib/name-visibility";
import { isWorkEmailFresh } from "@/lib/work-email-freshness";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCompanyDirectory, getExcludedGiverIds, normalizeCompany } from "@/lib/referrals";
import { publicPhotoUrl } from "@/lib/photo-visibility";

/**
 * Full searchable index (companies + professionals) for the referrals search box.
 * The client loads this once and filters in memory, so typing never waits on the server.
 * The caller is excluded, and so is anyone already working on a referral with them or who
 * declined them recently. Unverified professionals are still returned so the client can count
 * them, but the search UI does not offer them as actionable rows.
 */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const directory = await getCompanyDirectory();
  const companies = directory.map((c) => ({
    key: c.key,
    name: c.name,
    count: c.count,
    verifiedCount: c.verifiedCount,
    domain: c.domain,
  }));

  const supabase = createAdminClient();
  const { data } = await supabase
    .from("users")
    .select("id, full_name, job_title, company, profile_photo_url, visibility, work_email_verified_at, employment_status")
    .eq("is_active", true)
    .eq("is_blocked", false)
    .not("company", "is", null)
    .neq("id", user.id)
    .limit(5000);

  const excluded = await getExcludedGiverIds(user.id);
  // Between-jobs professionals are not listed as givers (PRD H3).
  const people = (data ?? [])
    .filter((m) => !excluded.has(m.id) && m.employment_status !== "between_jobs")
    .map((m) => ({
    id: m.id,
    name: publicName(m),
    title: m.job_title || null,
    company: (m.company ?? "").trim(),
    companyKey: normalizeCompany(m.company),
    photo: publicPhotoUrl(m),
    verified: isWorkEmailFresh(m.work_email_verified_at),
  }));

  return NextResponse.json({ companies, people });
}
