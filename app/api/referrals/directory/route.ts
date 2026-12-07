import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCompanyDirectory, normalizeCompany } from "@/lib/referrals";
import { publicPhotoUrl } from "@/lib/photo-visibility";

/**
 * Full searchable index (companies + professionals) for the referrals search box.
 * The client loads this once and filters in memory, so typing never waits on the server.
 * Results include verified and unverified professionals; the caller is excluded.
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
    logoUrl: c.logoUrl,
  }));

  const supabase = createAdminClient();
  const { data } = await supabase
    .from("users")
    .select("id, full_name, job_title, company, profile_photo_url, visibility, work_email_verified_at")
    .eq("is_active", true)
    .eq("is_blocked", false)
    .not("company", "is", null)
    .neq("id", user.id)
    .limit(5000);

  const people = (data ?? []).map((m) => ({
    id: m.id,
    name: m.full_name || "Professional",
    title: m.job_title || null,
    company: (m.company ?? "").trim(),
    companyKey: normalizeCompany(m.company),
    photo: publicPhotoUrl(m),
    verified: !!m.work_email_verified_at,
  }));

  return NextResponse.json({ companies, people });
}
