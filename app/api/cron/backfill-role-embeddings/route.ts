import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAdminSession } from "@/lib/admin-session";
import { buildRoleText, embedRoles } from "@/lib/referrals-fit";
import { getMemberCompanyKeys } from "@/lib/jobs/scrape-scope";
import { jobCutoffIso } from "@/lib/jobs/job-filters";

export const maxDuration = 60;

/** Roles embedded per run. The loop stops earlier if the time budget runs out. */
const PER_RUN = 800;
const BATCH = 50;
const TIME_BUDGET_MS = 45000;

export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}

/**
 * Fills scraped_jobs.role_embedding (the vector behind every fit percentage) for recent postings that
 * lack one, starting with companies that have a verified professional. Runs daily after the scrapers,
 * so any job saved without a vector gets one before people open the app.
 */
async function handle(request: Request) {
  const started = Date.now();
  const authHeader = request.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET?.trim();
  const isCron =
    (!!cronSecret && authHeader === `Bearer ${cronSecret}`) || request.headers.get("x-vercel-cron") === "1";
  if (!isCron && !(await getAdminSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!process.env.OPENAI_API_KEY) {
    return NextResponse.json({ error: "OPENAI_API_KEY is not set" }, { status: 500 });
  }

  const supabase = createAdminClient();
  const verified = await getMemberCompanyKeys(supabase);

  const { data: rows, error } = await supabase
    .from("scraped_jobs")
    .select("id, title, description, company")
    .is("role_embedding", null)
    .gte("posted_at", jobCutoffIso())
    .order("posted_at", { ascending: false })
    .limit(4000);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Verified companies first, then the rest if there is room.
  const all = rows ?? [];
  const isVerified = (c: unknown) => verified.has(String(c ?? "").trim().toLowerCase());
  const queue = [...all.filter((r) => isVerified(r.company)), ...all.filter((r) => !isVerified(r.company))].slice(0, PER_RUN);

  let embedded = 0;
  for (let i = 0; i < queue.length; i += BATCH) {
    if (Date.now() - started > TIME_BUDGET_MS) break;
    const chunk = queue.slice(i, i + BATCH);
    const vectors = await embedRoles(chunk.map((j) => buildRoleText((j.title as string) ?? "", j.description as string | null)));
    await Promise.all(
      chunk.map((j, k) => {
        const vec = vectors[k];
        if (!vec) return null;
        embedded += 1;
        return supabase.from("scraped_jobs").update({ role_embedding: vec }).eq("id", j.id as string);
      })
    );
  }

  return NextResponse.json({
    missingBefore: all.length,
    verifiedMissing: all.filter((r) => isVerified(r.company)).length,
    embedded,
    remaining: Math.max(0, all.length - embedded),
  });
}
