import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { REFERRAL_CREDIT_COST, notify } from "@/lib/referrals";

export const maxDuration = 60;

const SEND_DEADLINE_HOURS = 48;
const AUTO_CONFIRM_HOURS = 72;

/**
 * Hourly referral timers.
 *  - Accepted but no link within 48h: the request expires and the seeker is refunded.
 *  - Link posted but not confirmed within 72h: the referral completes and the giver is paid.
 * Each step claims the row with a conditional update first, so a run cannot pay or refund twice.
 */
export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}

async function handle(request: Request) {
  const authHeader = request.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET?.trim();
  const isVercelCron =
    request.headers.get("x-vercel-cron") === "1" ||
    request.headers.get("user-agent")?.toLowerCase().includes("vercel-cron");
  const isCron = (!!cronSecret && authHeader === `Bearer ${cronSecret}`) || isVercelCron;
  if (!isCron) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = createAdminClient();
  const now = Date.now();
  let expired = 0;
  let completed = 0;

  // 1. Send deadline: refund the seeker.
  const sendCutoff = new Date(now - SEND_DEADLINE_HOURS * 3600 * 1000).toISOString();
  const { data: stale } = await supabase
    .from("referral_requests")
    .select("id, seeker_id, giver_id, company")
    .eq("status", "accepted")
    .lt("accepted_at", sendCutoff)
    .limit(200);

  for (const r of stale ?? []) {
    const { data: claimed } = await supabase
      .from("referral_requests")
      .update({ status: "expired" })
      .eq("id", r.id)
      .eq("status", "accepted")
      .select("id")
      .maybeSingle();
    if (!claimed) continue;

    await supabase.rpc("add_wallet_credits", { p_user_id: r.seeker_id, p_amount: REFERRAL_CREDIT_COST });
    expired += 1;
    await notify(
      r.seeker_id,
      "Referral expired, credit refunded",
      `The professional at ${r.company} did not post a referral in time. Your credit has been refunded.`,
      "/referrals"
    );
    await notify(
      r.giver_id,
      "Referral expired",
      `The referral you accepted at ${r.company} was not posted within ${SEND_DEADLINE_HOURS} hours, so it expired.`,
      "/referrals"
    );
  }

  // 2. Auto-confirm: pay the giver when the seeker has not confirmed.
  const confirmCutoff = new Date(now - AUTO_CONFIRM_HOURS * 3600 * 1000).toISOString();
  const { data: unconfirmed } = await supabase
    .from("referral_requests")
    .select("id, seeker_id, giver_id, company")
    .eq("status", "referral_posted")
    .lt("posted_at", confirmCutoff)
    .limit(200);

  for (const r of unconfirmed ?? []) {
    const { data: claimed } = await supabase
      .from("referral_requests")
      .update({ status: "completed", completed_at: new Date().toISOString() })
      .eq("id", r.id)
      .eq("status", "referral_posted")
      .select("id")
      .maybeSingle();
    if (!claimed) continue;

    await supabase.rpc("add_wallet_credits", { p_user_id: r.giver_id, p_amount: REFERRAL_CREDIT_COST });
    completed += 1;
    await notify(
      r.giver_id,
      "Referral completed, credit earned",
      `Your referral at ${r.company} was completed automatically after ${AUTO_CONFIRM_HOURS} hours. You earned 1 credit.`,
      "/referrals"
    );
    await notify(
      r.seeker_id,
      "Referral completed automatically",
      `Your referral at ${r.company} was marked complete after ${AUTO_CONFIRM_HOURS} hours without confirmation.`,
      "/referrals"
    );
  }

  return NextResponse.json({ expired, completed });
}
