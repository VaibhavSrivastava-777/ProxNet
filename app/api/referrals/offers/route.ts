import { isWorkEmailFresh } from "@/lib/work-email-freshness";
import { connection, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  normalizeCompany,
  notify,
  OFFER_DAILY_CAP,
  OFFER_EXPIRY_DAYS,
  OFFER_NOTE_MAX,
  OFFER_PENDING_CAP_PER_SEEKER,
} from "@/lib/referrals";

/** Verified giver offers a referral for one role to an open-to-referrals candidate (PRD v2, B3). */
export async function POST(request: Request) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const candidateId = typeof body.candidateId === "string" ? body.candidateId : "";
  const roleTitle = typeof body.roleTitle === "string" ? body.roleTitle.trim() : "";
  const note = typeof body.note === "string" ? body.note.trim() : "";

  if (!candidateId) return NextResponse.json({ error: "Choose a candidate." }, { status: 400 });
  if (candidateId === user.id) return NextResponse.json({ error: "You cannot offer a referral to yourself." }, { status: 400 });
  if (roleTitle.length < 2 || roleTitle.length > 80) {
    return NextResponse.json({ error: "Enter the role title (2 to 80 characters)." }, { status: 400 });
  }
  if (note.length > OFFER_NOTE_MAX) {
    return NextResponse.json({ error: `Keep the note under ${OFFER_NOTE_MAX} characters.` }, { status: 400 });
  }

  const supabase = createAdminClient();

  const { data: giver } = await supabase
    .from("users")
    .select("full_name, company, work_email_verified_at")
    .eq("id", user.id)
    .single();
  if (!giver || !isWorkEmailFresh(giver.work_email_verified_at) || !normalizeCompany(giver.company)) {
    return NextResponse.json({ error: "Verify your work email to offer referrals." }, { status: 403 });
  }
  const giverCompany = (giver.company ?? "").trim();

  const { data: candidate } = await supabase
    .from("users")
    .select("id, company, open_to_referrals, is_active, is_blocked")
    .eq("id", candidateId)
    .maybeSingle();
  if (!candidate || !candidate.open_to_referrals || !candidate.is_active || candidate.is_blocked) {
    return NextResponse.json({ error: "This candidate is not available." }, { status: 404 });
  }
  // Hard rule (PRD section 5): never surface a seeker to someone at their current employer.
  if (normalizeCompany(candidate.company) === normalizeCompany(giverCompany)) {
    return NextResponse.json({ error: "This candidate is not available." }, { status: 404 });
  }

  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count: sentToday } = await supabase
    .from("referral_requests")
    .select("id", { count: "exact", head: true })
    .eq("giver_id", user.id)
    .eq("direction", "giver_initiated")
    .gte("created_at", since24h);
  if ((sentToday ?? 0) >= OFFER_DAILY_CAP) {
    return NextResponse.json(
      { error: `You have reached today's limit of ${OFFER_DAILY_CAP} offers. Try again tomorrow.` },
      { status: 429 }
    );
  }

  const since = new Date(Date.now() - OFFER_EXPIRY_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const { count: pendingForSeeker } = await supabase
    .from("referral_requests")
    .select("id", { count: "exact", head: true })
    .eq("seeker_id", candidateId)
    .eq("status", "offered")
    .gte("created_at", since);
  if ((pendingForSeeker ?? 0) >= OFFER_PENDING_CAP_PER_SEEKER) {
    return NextResponse.json(
      { error: "This candidate already has several pending offers. Try again later." },
      { status: 429 }
    );
  }

  const { data: created, error } = await supabase
    .from("referral_requests")
    .insert({
      seeker_id: candidateId,
      giver_id: user.id,
      company: giverCompany,
      status: "offered",
      direction: "giver_initiated",
      role_title: roleTitle,
      note: note || null,
    })
    .select("id")
    .single();

  if (error) {
    // Unique index: this giver already has an open offer for this candidate and role.
    if (error.code === "23505") {
      return NextResponse.json({ error: "You already sent an offer for this role to this candidate." }, { status: 409 });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await notify(
    candidateId,
    "Referral offer",
    `A verified professional at ${giverCompany} would like to refer you for ${roleTitle}.`,
    "/referrals"
  );

  return NextResponse.json({ ok: true, id: created.id });
}
