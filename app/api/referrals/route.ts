import { isWorkEmailFresh } from "@/lib/work-email-freshness";
import { connection } from "next/server";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { OFFER_EXPIRY_DAYS, REFERRAL_CREDIT_COST, notify, OFFER_NOTE_MAX } from "@/lib/referrals";
import { UNLABELLED_SEEKER_PENDING_CAP } from "@/lib/trust-ladder";
import { lastManualReminder } from "@/lib/referral-next-actions";

const REQUEST_COLUMNS =
  "id, seeker_id, giver_id, company, status, thread_id, referral_link, created_at, accepted_at, posted_at, completed_at, direction, role_title, note, nudges_muted_by, nudged_stages";

/** My requests as seeker, and requests waiting on me as giver. */
export async function GET() {
  await connection();
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = createAdminClient();

  // Offers nobody answered within the window expire (PRD v2, C2).
  const expiryCutoff = new Date(Date.now() - OFFER_EXPIRY_DAYS * 24 * 60 * 60 * 1000).toISOString();
  await supabase
    .from("referral_requests")
    .update({ status: "expired" })
    .eq("seeker_id", user.id)
    .eq("status", "offered")
    .lt("created_at", expiryCutoff);

  // Last active, for the giver signals. Written at most about once an hour per person.
  const now = new Date();
  await supabase
    .from("users")
    .update({ last_active_at: now.toISOString() })
    .eq("id", user.id)
    .or(`last_active_at.is.null,last_active_at.lt.${new Date(now.getTime() - 60 * 60 * 1000).toISOString()}`);

  const [{ data: me }, { data: asSeeker }, { data: asGiver }] = await Promise.all([
    supabase.from("users").select("wallet, work_email_verified_at").eq("id", user.id).single(),
    supabase
      .from("referral_requests")
      .select(REQUEST_COLUMNS)
      .eq("seeker_id", user.id)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("referral_requests")
      .select(REQUEST_COLUMNS)
      .eq("giver_id", user.id)
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  const all = [...(asSeeker ?? []), ...(asGiver ?? [])];
  const personIds = Array.from(new Set(all.flatMap((r) => [r.seeker_id, r.giver_id])));
  const { data: people } = personIds.length
    ? await supabase
        .from("users")
        .select("id, full_name, job_title, company, work_email_verified_at, show_name_to_verified")
        .in("id", personIds)
    : { data: [] as any[] };
  const byId = new Map((people ?? []).map((p) => [p.id, p]));

  // Until an offer is accepted, neither side sees the other's name (PRD v2, L0 anonymity).
  const withPeople = (r: any) => {
    let seeker = byId.get(r.seeker_id) ?? null;
    let giver = byId.get(r.giver_id) ?? null;
    const preAccept = r.direction === "giver_initiated" && ["offered", "declined", "expired"].includes(r.status);
    if (preAccept) {
      // A between-jobs seeker may show their name to verified givers before accept (PRD H9).
      if (r.giver_id === user.id) {
        seeker = seeker ? { ...seeker, full_name: seeker.show_name_to_verified ? seeker.full_name : null } : null;
      }
      if (r.seeker_id === user.id) giver = giver ? { ...giver, full_name: null } : null;
    }
    // Expose a yes/no for this viewer, not the list of user ids.
    const { nudges_muted_by, nudged_stages, ...rest } = r;
    // When the current stage began, and when an unanswered offer lapses (the only stage that expires).
    const stageSince =
      r.status === "accepted" ? r.accepted_at ?? r.created_at : r.status === "referral_posted" ? r.posted_at ?? r.created_at : r.created_at;
    const expiresAt =
      r.status === "offered" ? new Date(new Date(r.created_at).getTime() + OFFER_EXPIRY_DAYS * 24 * 60 * 60 * 1000).toISOString() : null;
    return {
      ...rest,
      seeker,
      giver,
      remindersMuted: (nudges_muted_by ?? []).includes(user.id),
      stageSince,
      expiresAt,
      lastRemindedAt: lastManualReminder(nudged_stages),
    };
  };

  return NextResponse.json({
    balance: me?.wallet ?? 0,
    verified: isWorkEmailFresh(me?.work_email_verified_at),
    creditCost: REFERRAL_CREDIT_COST,
    asSeeker: (asSeeker ?? []).map(withPeople),
    asGiver: (asGiver ?? []).map(withPeople),
  });
}

/** Seeker asks one professional for a referral. No charge until they accept. */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const giverId = body.giverId;
  // Optional: the role the seeker is asking about, and a short message the giver sees (UX review section 5).
  const roleTitle = typeof body.roleTitle === "string" ? body.roleTitle.trim().slice(0, 80) : "";
  const note = typeof body.note === "string" ? body.note.trim() : "";
  if (!giverId || typeof giverId !== "string") {
    return NextResponse.json({ error: "giverId is required" }, { status: 400 });
  }
  if (note.length > OFFER_NOTE_MAX) {
    return NextResponse.json({ error: `Keep your message under ${OFFER_NOTE_MAX} characters.` }, { status: 400 });
  }
  if (giverId === user.id) {
    return NextResponse.json({ error: "You cannot request a referral from yourself" }, { status: 400 });
  }

  const supabase = createAdminClient();

  const { data: me } = await supabase
    .from("users")
    .select("wallet, full_name, work_email_verified_at, resume_url, resume_text")
    .eq("id", user.id)
    .single();
  // Unverified professionals can request referrals. Only verified ones can accept (see accept route).
  if ((me?.wallet ?? 0) < REFERRAL_CREDIT_COST) {
    return NextResponse.json(
      { error: `You need ${REFERRAL_CREDIT_COST} credit to request a referral.` },
      { status: 402 }
    );
  }

  const { data: giver } = await supabase
    .from("users")
    .select("id, full_name, company, is_active, is_blocked, work_email_verified_at")
    .eq("id", giverId)
    .maybeSingle();
  if (!giver || !giver.company || !giver.is_active || giver.is_blocked || !isWorkEmailFresh(giver.work_email_verified_at)) {
    return NextResponse.json({ error: "This professional is not available" }, { status: 404 });
  }

  const { data: open } = await supabase
    .from("referral_requests")
    .select("id")
    .eq("seeker_id", user.id)
    .eq("giver_id", giverId)
    .in("status", ["requested", "accepted", "referral_posted"])
    .limit(1);
  if (open && open.length > 0) {
    return NextResponse.json({ error: "You already have an open request with this professional" }, { status: 409 });
  }

  // Seekers with no resume and no vouch can hold a few pending requests at a time (UX review section 11).
  const { count: vouchCount } = await supabase
    .from("referral_vouches")
    .select("id", { count: "exact", head: true })
    .eq("seeker_id", user.id);
  const hasResume = !!(me?.resume_url || me?.resume_text?.trim());
  if (!hasResume && (vouchCount ?? 0) === 0) {
    const { count: pending } = await supabase
      .from("referral_requests")
      .select("id", { count: "exact", head: true })
      .eq("seeker_id", user.id)
      .eq("status", "requested");
    if ((pending ?? 0) >= UNLABELLED_SEEKER_PENDING_CAP) {
      return NextResponse.json(
        { error: `Add your resume to send more than ${UNLABELLED_SEEKER_PENDING_CAP} requests at a time.` },
        { status: 429 }
      );
    }
  }

  // One accepted referral per company (the database also enforces this on accept).
  const { data: settled } = await supabase
    .from("referral_requests")
    .select("id")
    .eq("seeker_id", user.id)
    .ilike("company", giver.company.trim())
    .in("status", ["accepted", "referral_posted", "completed"])
    .limit(1);
  if (settled && settled.length > 0) {
    return NextResponse.json(
      { error: `You already have a referral at ${giver.company.trim()}. Only one is allowed per company.` },
      { status: 409 }
    );
  }

  const { data: created, error } = await supabase
    .from("referral_requests")
    .insert({
      seeker_id: user.id,
      giver_id: giverId,
      company: giver.company.trim(),
      role_title: roleTitle || null,
      note: note || null,
    })
    .select(REQUEST_COLUMNS)
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await notify(
    giverId,
    "Referral request",
    `${me?.full_name || "A professional"} asked for a referral at ${giver.company.trim()}.`,
    "/referrals"
  );

  return NextResponse.json({ request: created });
}
