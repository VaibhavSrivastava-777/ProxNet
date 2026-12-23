import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { runDailyBroadcasts } from "@/lib/referral-broadcast";

export const maxDuration = 60;

/** Daily, after new jobs are in: AI checks open jobs for everyone with an anonymous broadcast. */
export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret || request.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  // One check can take up to 30 seconds, so none is started late.
  return NextResponse.json(await runDailyBroadcasts(createAdminClient(), 28_000));
}
