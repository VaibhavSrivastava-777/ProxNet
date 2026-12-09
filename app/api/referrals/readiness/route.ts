import { connection, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { READINESS_NOTIFICATION_URL, referralReadinessGaps } from "@/lib/referrals-readiness";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Checks what is missing for referrals. Called once per browser session on login, which drives the popup.
 * Also writes one in-app notification per day while anything is missing.
 */
export async function GET() {
  await connection();
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = createAdminClient();
  const { data: me, error } = await supabase
    .from("users")
    .select("employment_status, job_title, work_email_verified_at, professional_bio, about, resume_url, resume_text")
    .eq("id", user.id)
    .single();
  if (error || !me) return NextResponse.json({ error: "Could not load profile." }, { status: 500 });

  const gaps = referralReadinessGaps(me);
  if (gaps.length === 0) return NextResponse.json({ gaps, complete: true });

  const since = new Date(Date.now() - DAY_MS).toISOString();
  const { data: recent } = await supabase
    .from("in_app_notifications")
    .select("id")
    .eq("user_id", user.id)
    .eq("url", READINESS_NOTIFICATION_URL)
    .gte("created_at", since)
    .limit(1);

  if (!recent || recent.length === 0) {
    const { error: insertError } = await supabase.from("in_app_notifications").insert({
      user_id: user.id,
      title: "Complete your profile to send and get referrals",
      body: `Missing: ${gaps.map((g) => g.label).join("; ")}.`,
      url: READINESS_NOTIFICATION_URL,
    });
    if (insertError) console.error("Readiness notification failed:", insertError);
  }

  return NextResponse.json({ gaps, complete: false });
}
