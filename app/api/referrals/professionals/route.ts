import { isWorkEmailFresh } from "@/lib/work-email-freshness";
import { connection, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCompanyDirectory, normalizeCompany } from "@/lib/referrals";
import { cardSkills, cardSummary, matchesQuery, redactIdentifiers } from "@/lib/referrals-card";

const MAX_QUERY = 80;
const MAX_RESULTS = 30;
const MAX_SCANNED = 1000;

/**
 * Search verified givers' pool of open-to-referrals professionals by summary, role or skill.
 * Results are anonymous like candidate cards. The giver's own company is excluded.
 *
 * Query: q (2 to 80 characters)
 */
export async function GET(request: Request) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const q = (new URL(request.url).searchParams.get("q") ?? "").trim();
  if (q.length < 2 || q.length > MAX_QUERY) {
    return NextResponse.json({ error: "Search for 2 to 80 characters." }, { status: 400 });
  }

  const supabase = createAdminClient();
  const { data: me } = await supabase
    .from("users")
    .select("company, work_email_verified_at")
    .eq("id", user.id)
    .single();
  if (!me || !isWorkEmailFresh(me.work_email_verified_at)) {
    return NextResponse.json({ error: "Verify your work email to search professionals." }, { status: 403 });
  }
  const myCompany = normalizeCompany(me.company);

  const { data: people, error } = await supabase
    .from("users")
    .select("id, company, full_name, job_title, anonymous_summary, tags")
    .eq("open_to_referrals", true)
    .eq("is_active", true)
    .eq("is_blocked", false)
    .neq("id", user.id)
    .limit(MAX_SCANNED);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Matching runs on the redacted text, so searching an employer name finds nothing and reveals nothing.
  const companyNames = (await getCompanyDirectory()).map((c) => c.name);

  const results = (people ?? [])
    .filter((p) => normalizeCompany(p.company) !== myCompany)
    .map((p) => {
      const identifiers = [p.company, p.full_name, ...companyNames];
      const summary = cardSummary(p.anonymous_summary, identifiers);
      const tags = Array.isArray(p.tags) ? p.tags.join(" ") : "";
      return { p, summary, matchText: [p.job_title, summary, redactIdentifiers(tags, identifiers)].filter(Boolean).join(" ") };
    })
    .filter(({ matchText }) => matchesQuery(q, matchText))
    .slice(0, MAX_RESULTS)
    .map(({ p, summary }) => ({
      id: p.id,
      headline: p.job_title || "Professional",
      summary,
      skills: cardSkills(p.tags),
      fit: null,
    }));

  return NextResponse.json({ results });
}
