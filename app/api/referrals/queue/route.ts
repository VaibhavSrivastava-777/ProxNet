import { connection, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { isWorkEmailFresh } from "@/lib/work-email-freshness";
import { getReferralQueue } from "@/lib/referral-queue";

/** Giver home: open roles at the giver's company, each with its top three candidates. */
export async function GET() {
  await connection();
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = createAdminClient();
  const { data: me } = await supabase.from("users").select("company, work_email_verified_at").eq("id", user.id).single();
  if (!me || !isWorkEmailFresh(me.work_email_verified_at) || !me.company?.trim()) {
    return NextResponse.json({ error: "Verify your work email to see candidates for your company's roles." }, { status: 403 });
  }
  const queue = await getReferralQueue(user.id, me.company);
  return NextResponse.json(queue, { headers: { "Cache-Control": "no-store" } });
}
