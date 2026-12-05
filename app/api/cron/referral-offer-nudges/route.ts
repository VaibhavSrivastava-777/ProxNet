import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { notify, OFFER_EXPIRY_DAYS } from "@/lib/referrals";

export const maxDuration = 60;

const HOUR = 3600 * 1000;

/**
 * Daily reminders for giver-initiated offers (PRD v2, E4). Runs once a day (Vercel Hobby cron limit).
 *  - Unanswered after 24h: remind the candidate once.
 *  - Unanswered after 5 days: remind the candidate once more.
 *  - Unanswered after 7 days: the offer expires and the giver is told.
 * Each reminder is recorded in nudged_stages, so it is sent at most once. Muted requests get no reminders.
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
  let reminded = 0;
  let expired = 0;

  const { data: open } = await supabase
    .from("referral_requests")
    .select("id, seeker_id, giver_id, company, role_title, created_at, nudged_stages, nudges_muted_by")
    .eq("status", "offered")
    .eq("direction", "giver_initiated")
    .limit(500);

  for (const offer of open ?? []) {
    const ageHours = (now - new Date(offer.created_at).getTime()) / HOUR;
    const sent: string[] = offer.nudged_stages ?? [];
    const muted: string[] = offer.nudges_muted_by ?? [];
    const role = offer.role_title || "a role";

    if (ageHours >= OFFER_EXPIRY_DAYS * 24) {
      const { data: claimed } = await supabase
        .from("referral_requests")
        .update({ status: "expired" })
        .eq("id", offer.id)
        .eq("status", "offered")
        .select("id")
        .maybeSingle();
      if (!claimed) continue;
      expired += 1;
      await notify(
        offer.giver_id,
        "Referral offer expired",
        `Your offer for ${role} at ${offer.company} was not answered within ${OFFER_EXPIRY_DAYS} days.`,
        "/referrals"
      );
      continue;
    }

    // Work out which reminders are due. Only the most recent one is sent; older due stages are recorded as done.
    const due: string[] = [];
    if (ageHours >= 24 && !sent.includes("offer_24h")) due.push("offer_24h");
    if (ageHours >= 5 * 24 && !sent.includes("offer_5d")) due.push("offer_5d");
    if (due.length === 0) continue;

    const { data: claimed } = await supabase
      .from("referral_requests")
      .update({ nudged_stages: [...sent, ...due] })
      .eq("id", offer.id)
      .eq("status", "offered")
      .select("id")
      .maybeSingle();
    if (!claimed) continue;

    if (muted.includes(offer.seeker_id)) continue;

    const latest = due.includes("offer_5d") ? "5 days" : "24 hours";
    await notify(
      offer.seeker_id,
      "Still waiting on your referral offer",
      `A verified professional at ${offer.company} offered to refer you for ${role} ${latest} ago. Accept or decline before it expires.`,
      "/referrals"
    );
    reminded += 1;
  }

  return NextResponse.json({ reminded, expired });
}
