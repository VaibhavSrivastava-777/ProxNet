import { connection, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { isWorkEmailFresh } from "@/lib/work-email-freshness";
import { normalizeCompany } from "@/lib/referrals";
import { getFitNotes, NOTES_DAILY_LIMIT } from "@/lib/referral-fit-notes";

const MAX_IDS = 12;

/**
 * Strengths, gaps and skills against a job.
 * Body: { jobId } for the caller's own resume (Jobs), or { jobId, candidateIds } for a verified giver
 * looking at candidates for a role at their own company (Refer). Results are cached.
 */
export async function POST(request: Request) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const jobId = typeof body.jobId === "string" ? body.jobId : "";
  const ids: string[] = Array.isArray(body.candidateIds)
    ? body.candidateIds.filter((x: unknown): x is string => typeof x === "string").slice(0, MAX_IDS)
    : [];
  if (!jobId) return NextResponse.json({ error: "jobId is required" }, { status: 400 });

  const supabase = createAdminClient();
  if (ids.length > 0) {
    const [{ data: me }, { data: job }] = await Promise.all([
      supabase.from("users").select("company, work_email_verified_at").eq("id", user.id).single(),
      supabase.from("scraped_jobs").select("company").eq("id", jobId).maybeSingle(),
    ]);
    if (!me || !isWorkEmailFresh(me.work_email_verified_at) || !job || normalizeCompany(job.company) !== normalizeCompany(me.company)) {
      return NextResponse.json({ error: "Not allowed." }, { status: 403 });
    }
  }

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count } = await supabase
    .from("referral_fit_notes")
    .select("candidate_id", { count: "exact", head: true })
    .eq("requested_by", user.id)
    .gte("created_at", since);
  const budget = Math.max(0, NOTES_DAILY_LIMIT - (count ?? 0));

  const notes = await getFitNotes({
    jobId,
    source: ids.length > 0 ? "card" : "resume",
    requestedBy: user.id,
    candidateIds: ids.length > 0 ? ids : [user.id],
    budget,
  });
  return NextResponse.json({ notes }, { headers: { "Cache-Control": "no-store" } });
}
