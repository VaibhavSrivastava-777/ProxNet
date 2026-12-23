import { publicName, referralRevealsNames } from "@/lib/name-visibility";
import { isWorkEmailFresh } from "@/lib/work-email-freshness";
import { connection } from "next/server";
import { after, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { OFFER_EXPIRY_DAYS, REFERRAL_CREDIT_COST, notify, OFFER_NOTE_MAX } from "@/lib/referrals";
import { UNLABELLED_SEEKER_PENDING_CAP } from "@/lib/trust-ladder";
import { buildReferralContext } from "@/lib/referral-context";
import { normalizeRole } from "@/lib/referral-offers";
import { isUuid } from "@/lib/chat/ids";
import type { ReferralContext } from "@/lib/chat/referral-stage";
import { lastManualReminder } from "@/lib/referral-next-actions";

const REQUEST_COLUMNS =
  "id, seeker_id, giver_id, company, status, thread_id, referral_link, created_at, accepted_at, posted_at, completed_at, direction, role_title, note, nudges_muted_by, nudged_stages";

/** A seeker between jobs can also show their name to professionals only (PRD H9). */
const seekerName = (p: { full_name?: string | null; visibility?: any; show_name_to_verified?: boolean | null } | null) =>
  p?.show_name_to_verified ? p.full_name?.trim() || null : publicName(p);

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

  const [{ data: me }, { data: asSeeker }, { data: asGiver }, { data: contexts }] = await Promise.all([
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
    // On its own, so the list still loads if this column has not been added to the database yet.
    supabase
      .from("referral_requests")
      .select("id, context")
      .eq("giver_id", user.id)
      .eq("status", "requested")
      .order("created_at", { ascending: false })
      .limit(100),
  ]);
  const contextById = new Map((contexts ?? []).map((c) => [c.id, c.context]));

  const all = [...(asSeeker ?? []), ...(asGiver ?? [])];
  const personIds = Array.from(new Set(all.flatMap((r) => [r.seeker_id, r.giver_id])));
  const { data: people } = personIds.length
    ? await supabase
        .from("users")
        .select("id, full_name, visibility, job_title, company, work_email_verified_at, show_name_to_verified")
        .in("id", personIds)
    : { data: [] as any[] };
  const byId = new Map((people ?? []).map((p) => [p.id, p]));

  // Until a referral is accepted, neither side sees the other's name unless that person chose to show it.
  // Requests AI sent from an anonymous broadcast never show a name before that, whatever the person's settings.
  const { data: viaAi, error: viaAiErr } = await supabase
    .from("referral_requests")
    .select("id")
    .or(`seeker_id.eq.${user.id},giver_id.eq.${user.id}`)
    .not("broadcast_id", "is", null)
    .limit(1000);
  const aiIds = new Set((viaAi ?? []).map((r) => r.id));
  // If this cannot be read, treat everything as anonymous, unless the column simply does not exist yet.
  const allAnonymous = !!viaAiErr && viaAiErr.code !== "42703";

  const withPeople = (r: any) => {
    const reveal = referralRevealsNames(r);
    const byAi = aiIds.has(r.id);
    const view = (id: string, name: (p: any) => string | null) => {
      const p = byId.get(id);
      if (!p) return null;
      const { visibility: _visibility, show_name_to_verified: _showToVerified, ...rest } = p;
      return { ...rest, full_name: reveal || id === user.id ? p.full_name : name(p) };
    };
    let seeker = view(r.seeker_id, byAi || allAnonymous ? () => null : seekerName);
    if (seeker && !reveal && r.seeker_id !== user.id) {
      // Their employer is not shown either, and an id would let someone look them up in the company list.
      seeker = { ...seeker, company: null, ...(byAi || allAnonymous ? { id: null } : {}) };
    }
    const giver = view(r.giver_id, publicName);
    // Expose a yes/no for this viewer, not the list of user ids.
    const { nudges_muted_by, nudged_stages, ...rest } = r;
    // When the current stage began, and when an unanswered offer lapses (the only stage that expires).
    const stageSince =
      r.status === "accepted" ? r.accepted_at ?? r.created_at : r.status === "referral_posted" ? r.posted_at ?? r.created_at : r.created_at;
    const expiresAt =
      r.status === "offered" ? new Date(new Date(r.created_at).getTime() + OFFER_EXPIRY_DAYS * 24 * 60 * 60 * 1000).toISOString() : null;
    return {
      ...rest,
      ...(seeker && seeker.id === null ? { seeker_id: null } : {}),
      byAi,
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
    asGiver: (asGiver ?? []).map((r) => ({ ...withPeople(r), context: contextById.get(r.id) ?? null })),
  });
}

/** Seeker asks one professional for a referral. No charge until they accept. */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const giverId = body.giverId;
  // Optional: the role the seeker is asking about, and a short message the giver sees (UX review section 5).
  const fullRoleTitle = typeof body.roleTitle === "string" ? body.roleTitle.trim().slice(0, 300) : "";
  const roleTitle = fullRoleTitle.slice(0, 80);
  // The posting they tapped, if any. It gives the referrer the link and a fit score.
  const jobId = typeof body.jobId === "string" && isUuid(body.jobId) ? body.jobId : null;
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
    .select("wallet, full_name, visibility, job_title, show_name_to_verified, work_email_verified_at, resume_url, resume_text")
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
    .select("role_title")
    .eq("seeker_id", user.id)
    .eq("giver_id", giverId)
    .in("status", ["requested", "accepted"])
    .limit(100);
  // Earlier referrals do not count against a new one. Only the same request, still unanswered or in progress, does.
  if (open?.some((r) => normalizeRole(r.role_title) === normalizeRole(roleTitle))) {
    return NextResponse.json({ error: "You already have an open request with this professional for this role" }, { status: 409 });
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

  // Scoring can take a few seconds, so the seeker does not wait for it.
  after(async () => {
    let context: ReferralContext | null = null;
    try {
      context = await buildReferralContext(supabase, { seekerId: user.id, company: giver.company.trim(), jobId, roleTitle: fullRoleTitle });
      const { error: saveErr } = await supabase.from("referral_requests").update({ context }).eq("id", created.id);
      if (saveErr) console.error("Could not save referral context:", saveErr.message);
    } catch (err) {
      console.error("Referral context failed:", err);
    }
    const role = context?.job?.title || roleTitle;
    const fit = context?.job && context.fit !== null ? ` Their fit: ${context.fit}%.` : "";
    await notify(
      giverId,
      "Referral request",
      `${seekerName(me) ?? (me?.job_title?.trim() ? `Someone (${me.job_title.trim()})` : "Someone")} asked for a referral${role ? ` for ${role}` : ""} at ${giver.company.trim()}.${fit}`,
      "/referrals"
    );
  });

  return NextResponse.json({ request: created });
}
