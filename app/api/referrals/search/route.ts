import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCompanyDirectory, normalizeCompany } from "@/lib/referrals";

/**
 * Search companies by name and professionals by designation.
 * Results include verified and unverified professionals.
 */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const q = (new URL(request.url).searchParams.get("q") ?? "").trim();
  if (q.length < 2) return NextResponse.json({ companies: [], people: [] });

  const needle = q.toLowerCase();

  const directory = await getCompanyDirectory();
  const companies = directory
    .filter((c) => c.name.toLowerCase().includes(needle))
    .slice(0, 10)
    .map((c) => ({ key: c.key, name: c.name, count: c.count, logoUrl: c.logoUrl }));

  // Escape LIKE wildcards in user input.
  const pattern = `%${q.replace(/[\%_]/g, (ch) => `\${ch}`)}%`;
  const supabase = createAdminClient();
  const { data } = await supabase
    .from("users")
    .select("id, full_name, job_title, company, profile_photo_url, work_email_verified_at")
    .eq("is_active", true)
    .eq("is_blocked", false)
    .ilike("job_title", pattern)
    .not("company", "is", null)
    .neq("id", user.id)
    .limit(30);

  const people = (data ?? []).map((m) => ({
    id: m.id,
    name: m.full_name || "Professional",
    title: m.job_title || null,
    company: (m.company ?? "").trim(),
    companyKey: normalizeCompany(m.company),
    photo: m.profile_photo_url || null,
    verified: !!m.work_email_verified_at,
  }));

  return NextResponse.json({ companies, people });
}
