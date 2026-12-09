import { connection, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { ANALYSIS_DAILY_LIMIT, fetchJobText, runFitAnalysis } from "@/lib/job-analysis";
import { getCompanyMembers, getExcludedGiverIds, normalizeCompany } from "@/lib/referrals";
import { isWorkEmailFresh } from "@/lib/work-email-freshness";
import { getGiverSignals, replyTimeLabel } from "@/lib/referral-signals";

/**
 * "Add a job" inside Matches (UX review section 5): paste a link (or the description), get the same
 * analysis as Check job fit, and receive a match card with the insiders for that company.
 */
export async function POST(request: Request) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const url = typeof body?.url === "string" ? body.url.trim() : "";
  const pasted = typeof body?.text === "string" ? body.text.trim() : "";

  const supabase = createAdminClient();
  const { data: me } = await supabase.from("users").select("full_name, resume_text").eq("id", user.id).single();
  if (!me?.resume_text?.trim()) {
    return NextResponse.json({ error: "Add your resume to your profile first.", code: "no_resume" }, { status: 400 });
  }

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count: usedToday } = await supabase
    .from("job_analyses")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .gte("created_at", since);
  if ((usedToday ?? 0) >= ANALYSIS_DAILY_LIMIT) {
    return NextResponse.json({ error: `You have reached today's limit of ${ANALYSIS_DAILY_LIMIT} analyses.`, code: "limit" }, { status: 429 });
  }

  let jobText: string | null = null;
  if (url) jobText = await fetchJobText(url);
  if (!jobText && pasted.length >= 200) jobText = pasted.slice(0, 12000);
  if (!jobText) {
    return NextResponse.json(
      {
        error: url ? "We couldn't read that link. Paste the job description instead." : "Paste the job description (at least a few sentences).",
        code: "no_job_text",
      },
      { status: 422 }
    );
  }

  let analysis;
  try {
    analysis = await runFitAnalysis(jobText, me.resume_text, me.full_name || "");
  } catch (err) {
    console.error("Add job analysis failed:", err);
    return NextResponse.json({ error: "Analysis is unavailable right now. Please try again." }, { status: 502 });
  }
  const company = (analysis.company ?? "").trim();
  if (!company) {
    return NextResponse.json({ error: "We couldn't find the company name in that job.", code: "no_company" }, { status: 422 });
  }

  const [members, excluded] = await Promise.all([getCompanyMembers(company, user.id), getExcludedGiverIds(user.id)]);
  const insiders = members.filter((m) => isWorkEmailFresh(m.work_email_verified_at) && !excluded.has(m.id));
  const joiningSoon = members.filter((m) => !isWorkEmailFresh(m.work_email_verified_at)).length;
  const signals = await getGiverSignals(supabase, insiders.map((m) => m.id));
  const hours = insiders.map((m) => signals.get(m.id)?.medianResponseHours).filter((h): h is number => typeof h === "number").sort((a, b) => a - b);
  const median = hours.length ? hours[Math.floor(hours.length / 2)] : null;

  const { data: companyRow } = await supabase.from("companies").select("logo_url, domain").eq("name_key", normalizeCompany(company)).maybeSingle();
  const domain = companyRow?.domain?.trim().toLowerCase();
  const logoUrl = companyRow?.logo_url || (domain ? `https://logos.hunter.io/${domain}` : null);

  const { error: insertErr } = await supabase.from("job_analyses").insert({
    user_id: user.id,
    company,
    company_key: normalizeCompany(company),
    job_title: analysis.title || null,
    job_url: url || null,
    analysis,
    insider_count: insiders.length,
  });
  if (insertErr) console.error("Failed to save job analysis:", insertErr);

  return NextResponse.json({
    match: {
      jobId: null,
      title: analysis.title || "Role",
      company,
      location: null,
      url: url || null,
      postedAt: null,
      fit: typeof analysis.fitScore === "number" ? Math.round(analysis.fitScore) : null,
      insiderCount: insiders.length,
      replyTime: replyTimeLabel(median),
      logoUrl,
      joiningSoon,
      interested: false,
    },
  });
}
