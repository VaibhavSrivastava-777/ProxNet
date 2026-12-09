import { isWorkEmailFresh } from "@/lib/work-email-freshness";
import { connection, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeCompany, notify } from "@/lib/referrals";

/** Weekly limit per verified giver, to stop vouch farming (UX review section 11). */
export const VOUCHES_PER_WEEK = 3;

/** "I worked with them": a verified professional vouches for a seeker who shares their past employer. */
export async function POST(request: Request) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const seekerId = typeof body.seekerId === "string" ? body.seekerId : "";
  if (!seekerId || seekerId === user.id) return NextResponse.json({ error: "Choose a person to vouch for." }, { status: 400 });

  const supabase = createAdminClient();
  const { data: me } = await supabase
    .from("users")
    .select("full_name, company, work_email_verified_at")
    .eq("id", user.id)
    .single();
  if (!me || !isWorkEmailFresh(me.work_email_verified_at) || !normalizeCompany(me.company)) {
    return NextResponse.json({ error: "Verify your work email to vouch for someone." }, { status: 403 });
  }
  const myCompany = (me.company ?? "").trim();

  const { data: seeker } = await supabase
    .from("users")
    .select("id, last_employer, is_active, is_blocked")
    .eq("id", seekerId)
    .maybeSingle();
  if (!seeker || !seeker.is_active || seeker.is_blocked) {
    return NextResponse.json({ error: "This person is not available." }, { status: 404 });
  }
  // Vouching needs shared history: the seeker's last employer must be the voucher's company.
  if (normalizeCompany(seeker.last_employer) !== normalizeCompany(myCompany)) {
    return NextResponse.json(
      { error: `You can vouch only for someone who worked with you at ${myCompany}.` },
      { status: 400 }
    );
  }

  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const { count: thisWeek } = await supabase
    .from("referral_vouches")
    .select("id", { count: "exact", head: true })
    .eq("voucher_id", user.id)
    .gte("created_at", weekAgo);
  if ((thisWeek ?? 0) >= VOUCHES_PER_WEEK) {
    return NextResponse.json({ error: `You can vouch for up to ${VOUCHES_PER_WEEK} people a week.` }, { status: 429 });
  }

  const { error } = await supabase
    .from("referral_vouches")
    .insert({ voucher_id: user.id, seeker_id: seekerId, company: myCompany });
  if (error) {
    if (error.code === "23505") return NextResponse.json({ error: "You already vouched for this person." }, { status: 409 });
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await notify(seekerId, "Vouched for you", `A professional at ${myCompany} worked with you and vouched for you.`, "/referrals");
  return NextResponse.json({ ok: true });
}
