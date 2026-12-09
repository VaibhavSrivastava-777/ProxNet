import { isWorkEmailFresh } from "@/lib/work-email-freshness";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCompanyMembers, normalizeCompany } from "@/lib/referrals";
import { ANALYSIS_DAILY_LIMIT, fetchJobText, runFitAnalysis } from "@/lib/job-analysis";

/**
 * Free job-fit analysis for a job link or pasted text, against the resume on file.
 * Ends in one of two ProxNet-only outcomes:
 *  - "insiders": verified professionals at the company exist -> request a referral.
 *  - "no_insider": none yet -> copy the message; ProxNet alerts the user when one joins.
 */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const url = typeof body?.url === "string" ? body.url.trim() : "";
  const pasted = typeof body?.text === "string" ? body.text.trim() : "";
  const companyOverride = typeof body?.company === "string" ? body.company.trim() : "";

  const supabase = createAdminClient();

  const { data: me } = await supabase
    .from("users")
    .select("full_name, resume_text")
    .eq("id", user.id)
    .single();

  if (!me?.resume_text?.trim()) {
    return NextResponse.json(
      { error: "Add your resume to your profile first, then run the analysis.", code: "no_resume" },
      { status: 400 }
    );
  }

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count: usedToday } = await supabase
    .from("job_analyses")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .gte("created_at", since);
  if ((usedToday ?? 0) >= ANALYSIS_DAILY_LIMIT) {
    return NextResponse.json(
      { error: `You have reached today's limit of ${ANALYSIS_DAILY_LIMIT} analyses. Try again tomorrow.`, code: "limit" },
      { status: 429 }
    );
  }

  let jobText: string | null = null;
  if (url) jobText = await fetchJobText(url);
  if (!jobText && pasted.length >= 200) jobText = pasted.slice(0, 12000);
  if (!jobText) {
    return NextResponse.json(
      {
        error: url
          ? "We couldn't read that link. Paste the job description instead."
          : "Paste the job description (at least a few sentences).",
        code: "no_job_text",
      },
      { status: 422 }
    );
  }

  let analysis;
  try {
    analysis = await runFitAnalysis(jobText, me.resume_text, me.full_name || "");
  } catch (err) {
    console.error("Job analysis failed:", err);
    return NextResponse.json({ error: "Analysis is unavailable right now. Please try again." }, { status: 502 });
  }

  const company = companyOverride || analysis.company;
  if (!company) {
    return NextResponse.json(
      { error: "We couldn't find the company name. Add it and run again.", code: "no_company" },
      { status: 422 }
    );
  }

  const members = await getCompanyMembers(company, user.id);
  const insiderCount = members.filter((m) => isWorkEmailFresh(m.work_email_verified_at)).length;

  const { error: insertErr } = await supabase.from("job_analyses").insert({
    user_id: user.id,
    company,
    company_key: normalizeCompany(company),
    job_title: analysis.title || null,
    job_url: url || null,
    analysis,
    insider_count: insiderCount,
  });
  if (insertErr) console.error("Failed to save job analysis:", insertErr);

  return NextResponse.json({
    company,
    analysis,
    insiderCount,
    outcome: insiderCount > 0 ? "insiders" : "no_insider",
  });
}
