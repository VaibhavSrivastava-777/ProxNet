import { connection, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createReferralThread, notify, OFFER_EXPIRY_DAYS } from "@/lib/referrals";

/** Candidate accepts or declines a giver-initiated offer (PRD v2, C2). Accepting opens the referral chat. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;

  const body = await request.json().catch(() => ({}));
  const action = body.action;
  if (action !== "accept" && action !== "decline") {
    return NextResponse.json({ error: "Action must be accept or decline." }, { status: 400 });
  }

  const supabase = createAdminClient();
  const { data: offer } = await supabase
    .from("referral_requests")
    .select("id, seeker_id, giver_id, company, status, direction, created_at")
    .eq("id", id)
    .maybeSingle();
  if (!offer || offer.seeker_id !== user.id || offer.direction !== "giver_initiated") {
    return NextResponse.json({ error: "Offer not found" }, { status: 404 });
  }
  if (offer.status !== "offered") {
    return NextResponse.json({ error: "This offer is no longer open." }, { status: 409 });
  }

  const ageMs = Date.now() - new Date(offer.created_at).getTime();
  if (ageMs > OFFER_EXPIRY_DAYS * 24 * 60 * 60 * 1000) {
    await supabase.from("referral_requests").update({ status: "expired" }).eq("id", offer.id).eq("status", "offered");
    return NextResponse.json({ error: "This offer has expired." }, { status: 409 });
  }

  if (action === "decline") {
    const { data: claimed } = await supabase
      .from("referral_requests")
      .update({ status: "declined" })
      .eq("id", offer.id)
      .eq("status", "offered")
      .select("id")
      .maybeSingle();
    if (!claimed) return NextResponse.json({ error: "This offer is no longer open." }, { status: 409 });
    return NextResponse.json({ ok: true, status: "declined" });
  }

  // Accept: claim first so a double-click cannot open two chats.
  // A duplicate error below is possible only until migration 20261225 has been run.
  const { data: claimed, error: claimErr } = await supabase
    .from("referral_requests")
    .update({ status: "accepted", accepted_at: new Date().toISOString() })
    .eq("id", offer.id)
    .eq("status", "offered")
    .select("id")
    .maybeSingle();
  if (claimErr?.code === "23505") {
    return NextResponse.json({ error: "You already have a referral at this company." }, { status: 409 });
  }
  if (claimErr) return NextResponse.json({ error: claimErr.message }, { status: 500 });
  if (!claimed) return NextResponse.json({ error: "This offer is no longer open." }, { status: 409 });

  let threadId: string;
  try {
    threadId = await createReferralThread({
      seekerId: offer.seeker_id,
      giverId: offer.giver_id,
      company: offer.company,
    });
  } catch (err) {
    console.error("Failed to create referral thread for offer:", err);
    await supabase.from("referral_requests").update({ status: "offered", accepted_at: null }).eq("id", offer.id);
    return NextResponse.json({ error: "Could not open the chat. Please try again." }, { status: 500 });
  }

  await supabase.from("referral_requests").update({ thread_id: threadId }).eq("id", offer.id);

  await notify(
    offer.giver_id,
    "Offer accepted",
    `Your referral offer at ${offer.company} was accepted. Open the chat to continue.`,
    `/jobs/chat/${threadId}`
  );

  return NextResponse.json({ ok: true, status: "accepted", threadId });
}
