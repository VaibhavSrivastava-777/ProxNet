import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { refreshStoredReferralProfile } from "@/lib/professional-summary";

export const maxDuration = 300;

const WINDOW_HOURS = 25;
const MAX_PER_RUN = 40;

/**
 * Daily catch-up for anonymous summaries (runs after the profile saves of the last day).
 * Rebuilds the summary for profiles changed since their summary was last written, and for profiles that have
 * never had one. Each rebuilt profile makes two model calls, so the run is capped.
 */
async function handle(request: Request) {
  const authHeader = request.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET?.trim();
  const isVercelCron =
    request.headers.get("x-vercel-cron") === "1" ||
    request.headers.get("user-agent")?.toLowerCase().includes("vercel-cron");
  const isCron = (!!cronSecret && authHeader === `Bearer ${cronSecret}`) || isVercelCron;
  if (!isCron) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = createAdminClient();
  const since = new Date(Date.now() - WINDOW_HOURS * 60 * 60 * 1000).toISOString();
  const { data: rows, error } = await supabase
    .from("users")
    .select("id, updated_at, anonymous_summary_at")
    .eq("is_active", true)
    .eq("is_blocked", false)
    .or(`updated_at.gte.${since},anonymous_summary_at.is.null`)
    .limit(MAX_PER_RUN * 3);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Skip profiles whose summary is already newer than their last change.
  const due = (rows ?? [])
    .filter((r) => !r.anonymous_summary_at || !r.updated_at || new Date(r.anonymous_summary_at) < new Date(r.updated_at))
    .slice(0, MAX_PER_RUN);

  let refreshed = 0;
  let failed = 0;
  for (const row of due) {
    try {
      await refreshStoredReferralProfile(supabase, row.id);
      refreshed++;
    } catch (err) {
      console.error("Daily summary refresh failed for", row.id, err);
      failed++;
    }
  }

  return NextResponse.json({ ok: true, considered: rows?.length ?? 0, refreshed, failed });
}

export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}
