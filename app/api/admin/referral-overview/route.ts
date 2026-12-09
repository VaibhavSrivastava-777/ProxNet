import { isWorkEmailFresh } from "@/lib/work-email-freshness";
import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { referralReadinessGaps } from "@/lib/referrals-readiness";

export const maxDuration = 60;

const DAY_MS = 24 * 60 * 60 * 1000;
const ROW_CAP = 10000;

/**
 * Referral metrics for the admin overview (admin only). Computed from the database on each call.
 */
export async function GET() {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = createAdminClient();
  const since30 = new Date(Date.now() - 30 * DAY_MS).toISOString();
  const since7 = new Date(Date.now() - 7 * DAY_MS).toISOString();

  const [{ data: people, error: peopleErr }, { data: requests, error: reqErr }] = await Promise.all([
    supabase
      .from("users")
      .select(
        "open_to_referrals, work_email_verified_at, job_title, professional_bio, about, resume_url, resume_text, anonymous_summary, referral_embedding, referral_reminder_sent_at, email"
      )
      .eq("is_active", true)
      .eq("is_blocked", false)
      .limit(ROW_CAP),
    supabase.from("referral_requests").select("status, created_at").gte("created_at", since30).limit(ROW_CAP),
  ]);
  if (peopleErr || reqErr) {
    return NextResponse.json({ error: (peopleErr ?? reqErr)?.message }, { status: 500 });
  }

  const gapCounts = { role: 0, company: 0, summary: 0, resume: 0 };
  let incomplete = 0;
  let reminderEligible = 0;
  let openToReferrals = 0;
  let verifiedGivers = 0;
  let summaries = 0;
  let rankable = 0;
  let remindedLast7 = 0;
  const cooldownCut = Date.now() - 7 * DAY_MS;

  for (const p of people ?? []) {
    if (p.open_to_referrals) openToReferrals++;
    if (isWorkEmailFresh(p.work_email_verified_at)) verifiedGivers++;
    if (p.anonymous_summary) summaries++;
    if (p.referral_embedding) rankable++;
    if (p.referral_reminder_sent_at && new Date(p.referral_reminder_sent_at).getTime() >= Date.now() - 7 * DAY_MS) {
      remindedLast7++;
    }

    const gaps = referralReadinessGaps(p);
    if (gaps.length > 0) {
      incomplete++;
      for (const g of gaps) gapCounts[g.key]++;
      const cooledDown = !p.referral_reminder_sent_at || new Date(p.referral_reminder_sent_at).getTime() < cooldownCut;
      if (p.email && cooledDown) reminderEligible++;
    }
  }

  const statusCounts: Record<string, number> = {};
  for (const r of requests ?? []) {
    const key = String(r.status);
    statusCounts[key] = (statusCounts[key] ?? 0) + 1;
  }

  const total = (people ?? []).length;
  return NextResponse.json({
    professionals: {
      total,
      openToReferrals,
      verifiedGivers,
      summaries,
      rankable,
    },
    readiness: {
      incomplete,
      gapCounts,
      reminderEligible,
      remindedLast7,
    },
    requests30d: {
      total: (requests ?? []).length,
      byStatus: statusCounts,
    },
    capped: total >= ROW_CAP,
  });
}
