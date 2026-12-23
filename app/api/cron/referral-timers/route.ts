import { convertStoredWorkEmails } from "@/lib/work-email-fingerprint";
import { ONBOARDING_EVENT_DAYS } from "@/lib/onboarding-events";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { notify } from "@/lib/referrals";

export const maxDuration = 60;

const HOUR = 3600 * 1000;

/**
 * Hourly reminders for accepted and posted referrals (PRD v2, E4). Nothing is expired or paid automatically.
 *  - Accepted, no link after 48h: remind the giver.
 *  - Accepted, no link after 5 days: remind the giver again.
 *  - Link posted, not confirmed after 3 days: remind the seeker.
 * Each reminder is recorded in nudged_stages, so it is sent at most once. Muted requests get no reminders.
 */
export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}

type Stage = { key: string; recipient: "giver" | "seeker"; afterHours: number; title: string; body: (company: string) => string };

const ACCEPTED_STAGES: Stage[] = [
  {
    key: "accepted_48h",
    recipient: "giver",
    afterHours: 48,
    title: "Referral still to submit",
    body: (c) => `You accepted a referral request at ${c} two days ago. Post the referral link in the chat when it is submitted.`,
  },
  {
    key: "accepted_5d",
    recipient: "giver",
    afterHours: 5 * 24,
    title: "Referral still waiting",
    body: (c) => `The referral you accepted at ${c} has not been posted yet. Post the link in the chat when it is submitted.`,
  },
];

const POSTED_STAGES: Stage[] = [
  {
    key: "posted_3d",
    recipient: "seeker",
    afterHours: 3 * 24,
    title: "Please confirm your referral",
    body: (c) => `A referral was posted for you at ${c} three days ago. Confirm once you have received it.`,
  },
];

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

  const { data: rows } = await supabase
    .from("referral_requests")
    .select("id, seeker_id, giver_id, company, status, accepted_at, posted_at, nudged_stages, nudges_muted_by")
    .in("status", ["accepted", "referral_posted"])
    .limit(500);

  for (const r of rows ?? []) {
    const stages = r.status === "accepted" ? ACCEPTED_STAGES : POSTED_STAGES;
    const since = r.status === "accepted" ? r.accepted_at : r.posted_at;
    if (!since) continue;
    const ageHours = (now - new Date(since).getTime()) / HOUR;
    const sent: string[] = r.nudged_stages ?? [];
    const muted: string[] = r.nudges_muted_by ?? [];

    // Only the latest due stage is sent. Earlier due stages are recorded as done, so nothing double-sends.
    const due = stages.filter((s) => ageHours >= s.afterHours && !sent.includes(s.key));
    if (due.length === 0) continue;
    const latest = due[due.length - 1];

    const { data: claimed } = await supabase
      .from("referral_requests")
      .update({ nudged_stages: [...sent, ...due.map((s) => s.key)] })
      .eq("id", r.id)
      .eq("status", r.status)
      .select("id")
      .maybeSingle();
    if (!claimed) continue;

    const recipientId = latest.recipient === "giver" ? r.giver_id : r.seeker_id;
    if (muted.includes(recipientId)) continue;

    await notify(recipientId, latest.title, latest.body(r.company), "/referrals");
    reminded += 1;
  }

  // Privacy clean-up: no plain work address stays in the database, and old onboarding steps are removed.
  let workEmails: { users: number; codes: number; failed: number } | { error: string };
  try {
    workEmails = await convertStoredWorkEmails(supabase);
  } catch (err) {
    console.error("Work email clean-up failed:", err);
    workEmails = { error: "failed" };
  }
  const { error: eventsErr } = await supabase
    .from("onboarding_events")
    .delete()
    .lt("created_at", new Date(now - ONBOARDING_EVENT_DAYS * 24 * HOUR).toISOString());
  if (eventsErr) console.error("Onboarding step clean-up failed:", eventsErr.message);

  return NextResponse.json({ reminded, workEmails });
}
