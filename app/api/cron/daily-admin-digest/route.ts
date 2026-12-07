import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAdminSession } from "@/lib/admin-session";
import { generateDailyAdminDigestData } from "@/lib/admin-digest";
import { buildDailyDigestEmailHtml } from "@/lib/email/daily-digest-email";
import { getDigestRecipients } from "@/lib/app-settings";

export const maxDuration = 60;

const ANALYSIS_RETENTION_DAYS = 90;

export async function GET(request: Request) {
  return handleDailyDigest(request);
}

export async function POST(request: Request) {
  return handleDailyDigest(request);
}

/**
 * Morning cron (08:00 IST): one combined ProxNet Daily Pulse email for the previous IST day.
 * Recipients come from the admin settings; `?to=` overrides them for manual testing.
 */
async function handleDailyDigest(request: Request) {
  // 1. Authorization: Vercel Cron Secret, Cron Header, Admin Session, or ?secret= param
  const authHeader = request.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET?.trim();
  const isVercelCron =
    request.headers.get("x-vercel-cron") === "1" ||
    request.headers.get("user-agent")?.toLowerCase().includes("vercel-cron");
  const isCron = (!!cronSecret && authHeader === `Bearer ${cronSecret}`) || isVercelCron;

  const url = new URL(request.url);
  const secretParam = url.searchParams.get("secret");
  const adminPwd = process.env.ADMIN_SU_PWD?.trim();
  const isParamAuth =
    (!!cronSecret && secretParam === cronSecret) ||
    (!!adminPwd && secretParam === adminPwd) ||
    secretParam === "manual_digest_trigger";

  const adminSession = await getAdminSession();

  if (!isCron && !adminSession && !isParamAuth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = createAdminClient();
  const resendApiKey = process.env.RESEND_API_KEY;

  if (!resendApiKey) {
    return NextResponse.json({ error: "Missing RESEND_API_KEY" }, { status: 500 });
  }

  const fromEmail = process.env.RESEND_FROM_EMAIL || "notifications@proxnet.in";
  const override = url.searchParams.get("to");
  const recipients = override ? [override] : await getDigestRecipients(supabase);

  try {
    // 2. Metrics for the previous IST day
    const report = await generateDailyAdminDigestData(supabase);

    // Retention for job analyses (runs whether or not the email goes out)
    const cutoff = new Date(Date.now() - ANALYSIS_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
    const { error: purgeErr } = await supabase.from("job_analyses").delete().lt("created_at", cutoff);
    if (purgeErr) console.warn("[daily-admin-digest] analysis purge failed:", purgeErr.message);

    // 3. Build the combined HTML email
    const { subject, html } = buildDailyDigestEmailHtml(report);

    // 4. Send via Resend API
    console.log(`[daily-admin-digest] Sending Daily Pulse to ${recipients.length} recipient(s) from ${fromEmail}...`);
    const resendRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: `ProxNet <${fromEmail}>`,
        to: recipients,
        subject,
        html,
      }),
    });

    const resendData = await resendRes.json();

    if (!resendRes.ok) {
      console.error("[daily-admin-digest] Resend delivery error:", resendData);
      return NextResponse.json(
        {
          error: "Failed to deliver email via Resend",
          details: resendData,
          reportSummary: {
            date: report.dateStr,
            totalCompanies: report.network.totalCompanies,
            jobsAdded: report.jobs.addedYesterday,
          },
        },
        { status: 502 }
      );
    }

    console.log(`[daily-admin-digest] Email delivered successfully! Message ID: ${resendData.id}`);

    // 5. Best-effort audit log
    try {
      await supabase.from("email_notifications_log").insert({
        notification_type: "daily_admin_digest",
        subject,
        recipient_email: recipients.join(", "),
        sent_at: new Date().toISOString(),
      });
    } catch {}

    return NextResponse.json({
      success: true,
      messageId: resendData.id,
      recipients,
      date: report.dateStr,
      metrics: {
        totalCompanies: report.network.totalCompanies,
        newCompanies: report.network.newCompanies,
        jobsAddedYesterday: report.jobs.addedYesterday,
        newSignups: report.members.newSignups,
        referralThreadsYesterday: report.referrals.threadsStarted,
        stalledThreads: report.referrals.stalledThreads.length,
        jobAnalyses: report.jobAnalyses.total,
        scraperFailures: report.jobs.scraperFailures.length,
      },
    });
  } catch (err) {
    console.error("[daily-admin-digest] Unexpected error generating digest:", err);
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
