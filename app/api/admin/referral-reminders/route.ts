import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { referralReadinessGaps, type ReadinessGap } from "@/lib/referrals-readiness";
import { referralReminderEmail, REMINDER_COOLDOWN_DAYS } from "@/lib/referral-reminder-email";

export const maxDuration = 300;

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;
// Resend allows a small number of requests per second. Pause between sends.
const SEND_GAP_MS = 600;
const DAY_MS = 24 * 60 * 60 * 1000;

type Candidate = {
  id: string;
  email: string;
  full_name: string | null;
  gaps: ReadinessGap[];
};

/** Active professionals with a missing referral requirement, not reminded within the cooldown. */
async function findCandidates(): Promise<Candidate[]> {
  const supabase = createAdminClient();
  const cutoff = new Date(Date.now() - REMINDER_COOLDOWN_DAYS * DAY_MS).toISOString();
  const { data, error } = await supabase
    .from("users")
    .select(
      "id, email, full_name, job_title, work_email_verified_at, professional_bio, about, resume_url, resume_text, referral_reminder_sent_at"
    )
    .eq("is_active", true)
    .eq("is_blocked", false)
    .not("email", "is", null)
    .or(`referral_reminder_sent_at.is.null,referral_reminder_sent_at.lt.${cutoff}`)
    .order("id", { ascending: true })
    .limit(5000);
  if (error) throw error;

  return (data ?? [])
    .map((u) => ({ id: u.id, email: u.email as string, full_name: u.full_name, gaps: referralReadinessGaps(u) }))
    .filter((u) => u.gaps.length > 0);
}

function firstName(full: string | null): string {
  return (full ?? "").trim().split(/\s+/)[0] ?? "";
}

export async function GET() {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const candidates = await findCandidates();
    return NextResponse.json({ eligible: candidates.length, cooldownDays: REMINDER_COOLDOWN_DAYS });
  } catch (err) {
    console.error("Reminder preview failed:", err);
    return NextResponse.json({ error: "Could not load reminder recipients." }, { status: 500 });
  }
}

/**
 * Sends one batch of profile reminders (admin only). Call again to send the next batch; professionals reminded
 * in this batch are excluded by the cooldown. Recipient addresses are never returned.
 *
 * Body: { limit?: number (default 50, max 100), dryRun?: boolean }
 */
export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const requested = Number.parseInt(String(body.limit ?? ""), 10);
  const limit = Number.isFinite(requested) ? Math.min(Math.max(requested, 1), MAX_LIMIT) : DEFAULT_LIMIT;
  const dryRun = body.dryRun === true;

  const apiKey = process.env.RESEND_API_KEY;
  if (!dryRun && !apiKey) return NextResponse.json({ error: "Missing RESEND_API_KEY" }, { status: 500 });

  let candidates: Candidate[];
  try {
    candidates = await findCandidates();
  } catch (err) {
    console.error("Reminder selection failed:", err);
    return NextResponse.json({ error: "Could not load reminder recipients." }, { status: 500 });
  }

  const batch = candidates.slice(0, limit);
  if (dryRun) {
    return NextResponse.json({ dryRun: true, wouldSend: batch.length, eligible: candidates.length });
  }

  const supabase = createAdminClient();
  const from = process.env.RESEND_FROM_EMAIL || "notifications@proxnet.in";
  const profileUrl = `${process.env.NEXTAUTH_URL || "https://proxnet.in"}/profile?complete=referrals`;
  let sent = 0;
  let failed = 0;

  for (const [i, c] of batch.entries()) {
    if (i > 0) await new Promise((r) => setTimeout(r, SEND_GAP_MS));
    const email = referralReminderEmail({ firstName: firstName(c.full_name), gaps: c.gaps, profileUrl });
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: `ProxNet <${from}>`,
          to: [c.email],
          subject: email.subject,
          text: email.text,
          html: email.html,
        }),
      });
      if (!res.ok) {
        failed++;
        console.error("[referral-reminders] Resend error:", res.status);
        continue;
      }
      await supabase.from("users").update({ referral_reminder_sent_at: new Date().toISOString() }).eq("id", c.id);
      sent++;
    } catch (err) {
      failed++;
      console.error("[referral-reminders] send failed:", err);
    }
  }

  // Failed recipients stay eligible, so the client stops when a batch sends nothing.
  return NextResponse.json({
    sent,
    failed,
    remaining: Math.max(candidates.length - batch.length, 0),
    done: candidates.length <= limit,
  });
}
