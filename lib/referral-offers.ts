import { normalizeCompany, notify, OFFER_DAILY_CAP, OFFER_EXPIRY_DAYS, OFFER_NOTE_MAX, OFFER_PENDING_CAP_PER_SEEKER } from "@/lib/referrals";
import { isWorkEmailFresh } from "@/lib/work-email-freshness";
import { createAdminClient } from "@/lib/supabase/admin";

/** An offer in any of these states still counts: the same professional is not offered the same role again. */
export const OFFER_BLOCKING_STATUSES = ["offered", "requested", "accepted", "referral_posted", "completed", "declined"] as const;

export type OfferResult = { ok: true; id: string } | { ok: false; status: number; error: string };

/**
 * A verified giver offers a referral for one role to one open-to-referrals candidate (PRD v2, B3).
 * Shared by the single and bulk offer routes so the rules live in one place.
 */
export async function createGiverOffer(params: {
  giverId: string;
  candidateId: string;
  roleTitle: string;
  note: string;
}): Promise<OfferResult> {
  const { giverId, candidateId, roleTitle, note } = params;
  if (!candidateId) return { ok: false, status: 400, error: "Choose a candidate." };
  if (candidateId === giverId) return { ok: false, status: 400, error: "You cannot offer a referral to yourself." };
  if (roleTitle.length < 2 || roleTitle.length > 80) {
    return { ok: false, status: 400, error: "Enter the role title (2 to 80 characters)." };
  }
  if (note.length > OFFER_NOTE_MAX) return { ok: false, status: 400, error: `Keep the note under ${OFFER_NOTE_MAX} characters.` };

  const supabase = createAdminClient();

  const { data: giver } = await supabase
    .from("users")
    .select("full_name, company, work_email_verified_at")
    .eq("id", giverId)
    .single();
  if (!giver || !isWorkEmailFresh(giver.work_email_verified_at) || !normalizeCompany(giver.company)) {
    return { ok: false, status: 403, error: "Verify your work email to offer referrals." };
  }
  const giverCompany = (giver.company ?? "").trim();

  const { data: candidate } = await supabase
    .from("users")
    .select("id, company, open_to_referrals, is_active, is_blocked")
    .eq("id", candidateId)
    .maybeSingle();
  if (!candidate || !candidate.open_to_referrals || !candidate.is_active || candidate.is_blocked) {
    return { ok: false, status: 404, error: "This candidate is not available." };
  }
  // Hard rule (PRD section 5): never surface a seeker to someone at their current employer.
  if (normalizeCompany(candidate.company) === normalizeCompany(giverCompany)) {
    return { ok: false, status: 404, error: "This candidate is not available." };
  }

  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count: sentToday } = await supabase
    .from("referral_requests")
    .select("id", { count: "exact", head: true })
    .eq("giver_id", giverId)
    .eq("direction", "giver_initiated")
    .gte("created_at", since24h);
  if ((sentToday ?? 0) >= OFFER_DAILY_CAP) {
    return { ok: false, status: 429, error: `You have reached today's limit of ${OFFER_DAILY_CAP} offers. Try again tomorrow.` };
  }

  const since = new Date(Date.now() - OFFER_EXPIRY_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const { count: pendingForSeeker } = await supabase
    .from("referral_requests")
    .select("id", { count: "exact", head: true })
    .eq("seeker_id", candidateId)
    .eq("status", "offered")
    .gte("created_at", since);
  if ((pendingForSeeker ?? 0) >= OFFER_PENDING_CAP_PER_SEEKER) {
    return { ok: false, status: 429, error: "This candidate already has several pending offers. Try again later." };
  }

  // One offer per giver, candidate and role, whatever happened to the earlier one (only withdrawn or expired ones can be repeated).
  const { data: earlier } = await supabase
    .from("referral_requests")
    .select("id, role_title")
    .eq("giver_id", giverId)
    .eq("seeker_id", candidateId)
    .eq("direction", "giver_initiated")
    .in("status", [...OFFER_BLOCKING_STATUSES]);
  const roleKey = roleTitle.trim().toLowerCase();
  if ((earlier ?? []).some((r) => (r.role_title ?? "").trim().toLowerCase() === roleKey)) {
    return { ok: false, status: 409, error: "You already offered a referral for this role to this candidate." };
  }

  const { data: created, error } = await supabase
    .from("referral_requests")
    .insert({
      seeker_id: candidateId,
      giver_id: giverId,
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
      return { ok: false, status: 409, error: "You already sent an offer for this role to this candidate." };
    }
    return { ok: false, status: 500, error: error.message };
  }

  await notify(
    candidateId,
    "Referral offer",
    `A verified professional at ${giverCompany} would like to refer you for ${roleTitle}.`,
    "/referrals"
  );
  return { ok: true, id: created.id as string };
}
