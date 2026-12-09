import { isWorkEmailFresh } from "@/lib/work-email-freshness";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { REFERRAL_CREDIT_COST, createReferralThread, notify } from "@/lib/referrals";

/**
 * Giver accepts. The seeker is charged here, not when they asked.
 * Order: claim the request (DB allows one accepted referral per seeker per company)
 * -> spend the seeker's credit atomically -> open the chat.
 */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;

  const supabase = createAdminClient();

  const { data: req } = await supabase
    .from("referral_requests")
    .select("id, seeker_id, giver_id, company, status")
    .eq("id", id)
    .maybeSingle();
  if (!req || req.giver_id !== user.id) {
    return NextResponse.json({ error: "Request not found" }, { status: 404 });
  }
  if (req.status !== "requested") {
    return NextResponse.json({ error: "This request is no longer open" }, { status: 409 });
  }

  const { data: me } = await supabase.from("users").select("work_email_verified_at").eq("id", user.id).single();
  if (!me || !isWorkEmailFresh(me.work_email_verified_at)) {
    return NextResponse.json({ error: "Verify your work email before accepting referral requests." }, { status: 403 });
  }

  // Claim atomically. The unique index rejects a second accepted referral for this seeker at this company.
  const { data: claimed, error: claimErr } = await supabase
    .from("referral_requests")
    .update({ status: "accepted", accepted_at: new Date().toISOString() })
    .eq("id", req.id)
    .eq("status", "requested")
    .select("id")
    .maybeSingle();
  if (claimErr?.code === "23505") {
    return NextResponse.json({ error: "This seeker already has a referral at this company." }, { status: 409 });
  }
  if (claimErr) return NextResponse.json({ error: claimErr.message }, { status: 500 });
  if (!claimed) {
    return NextResponse.json({ error: "This request is no longer open" }, { status: 409 });
  }

  const revertClaim = () =>
    supabase.from("referral_requests").update({ status: "requested", accepted_at: null }).eq("id", req.id);

  // Spend atomically: returns nothing if the seeker's balance is below the cost.
  // Skipped while referral credits are disabled (cost 0).
  if (REFERRAL_CREDIT_COST > 0) {
    const { data: spent, error: spendErr } = await supabase.rpc("spend_wallet_credits", {
      p_user_id: req.seeker_id,
      p_amount: REFERRAL_CREDIT_COST,
    });
    if (spendErr || spent === null || spent === undefined) {
      await revertClaim();
      return NextResponse.json({ error: "The seeker does not have enough credits for this referral." }, { status: 402 });
    }
  }

  let threadId: string;
  try {
    threadId = await createReferralThread({
      seekerId: req.seeker_id,
      giverId: req.giver_id,
      company: req.company,
    });
  } catch (err) {
    console.error("Failed to create referral thread:", err);
    // Undo the claim and refund the charge so the seeker is not left out of pocket.
    await revertClaim();
    if (REFERRAL_CREDIT_COST > 0) {
      await supabase.rpc("add_wallet_credits", { p_user_id: req.seeker_id, p_amount: REFERRAL_CREDIT_COST });
    }
    return NextResponse.json({ error: "Could not open the chat. Please try again." }, { status: 500 });
  }

  await supabase.from("referral_requests").update({ thread_id: threadId }).eq("id", req.id);

  await notify(
    req.seeker_id,
    "Referral request accepted",
    `Your referral request at ${req.company} was accepted. Open the chat to continue.`,
    `/jobs/chat/${threadId}`
  );

  return NextResponse.json({ threadId });
}
