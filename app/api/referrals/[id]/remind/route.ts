import { connection, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { notify } from "@/lib/referrals";
import { lastManualReminder, reminderAvailability, withManualReminder } from "@/lib/referral-next-actions";

/**
 * One side of a referral nudges the other. Goes out as an in-app notification, a push and an email
 * (all referral-type, so the notification policy allows them). At most one per referral per day, and
 * never to someone who muted reminders for it.
 */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;

  const supabase = createAdminClient();
  const { data: req } = await supabase
    .from("referral_requests")
    .select("id, seeker_id, giver_id, company, role_title, status, direction, created_at, accepted_at, posted_at, nudged_stages, nudges_muted_by")
    .eq("id", id)
    .maybeSingle();
  if (!req || (req.seeker_id !== user.id && req.giver_id !== user.id)) {
    return NextResponse.json({ error: "Request not found" }, { status: 404 });
  }

  const byGiver = user.id === req.giver_id;
  const recipientId = byGiver ? req.seeker_id : req.giver_id;
  const role = req.role_title || "a role";

  // Who is expected to move in each stage. Only the person being waited on can be reminded.
  let title: string;
  let body: string;
  if (req.status === "offered" && byGiver) {
    title = "Reminder: referral offer waiting";
    body = `A verified professional at ${req.company} is still waiting for your answer on their referral offer for ${role}. Accept or decline.`;
  } else if (req.status === "requested" && !byGiver) {
    title = "Reminder: referral request waiting";
    body = `A candidate is still waiting for your answer on their referral request for ${role} at ${req.company}.`;
  } else if (req.status === "accepted" && !byGiver) {
    title = "Reminder: referral to submit";
    body = `A candidate is waiting for you to submit their referral for ${role} at ${req.company}. Post the link in the chat once it is done.`;
  } else if (req.status === "referral_posted" && byGiver) {
    title = "Reminder: confirm your referral";
    body = `Your referral for ${role} at ${req.company} has been posted. Confirm once you have received it.`;
  } else {
    return NextResponse.json({ error: "There is nothing to remind about at this stage." }, { status: 409 });
  }

  const stageSince =
    req.status === "accepted" ? req.accepted_at ?? req.created_at : req.status === "referral_posted" ? req.posted_at ?? req.created_at : req.created_at;
  const sent: string[] = req.nudged_stages ?? [];
  const availability = reminderAvailability({ stageSince, lastRemindedAt: lastManualReminder(sent) });
  if (!availability.canRemind) {
    return NextResponse.json({ error: availability.reason ?? "Reminder not available yet." }, { status: 429 });
  }

  const muted: string[] = req.nudges_muted_by ?? [];
  if (muted.includes(recipientId)) {
    return NextResponse.json({ error: "They have turned off reminders for this referral." }, { status: 409 });
  }

  // Claim the slot first (status must be unchanged), so a double tap sends one reminder.
  const { data: claimed } = await supabase
    .from("referral_requests")
    .update({ nudged_stages: withManualReminder(sent, new Date()) })
    .eq("id", req.id)
    .eq("status", req.status)
    .select("id")
    .maybeSingle();
  if (!claimed) return NextResponse.json({ error: "This referral just changed. Refresh and try again." }, { status: 409 });

  await notify(recipientId, title, body, "/referrals");
  return NextResponse.json({ ok: true });
}
