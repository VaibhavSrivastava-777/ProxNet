import { after, connection, NextResponse } from "next/server";
import { signalThread } from "@/lib/chat/signal";
import { getCurrentUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { notify } from "@/lib/referrals";

/** Either party withdraws an open request or offer. Releases the seeker's slot at that company. */
const WITHDRAWABLE = ["requested", "offered", "accepted", "referral_posted"];

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;

  const supabase = createAdminClient();
  const { data: req } = await supabase
    .from("referral_requests")
    .select("id, seeker_id, giver_id, company, status, thread_id")
    .eq("id", id)
    .maybeSingle();
  if (!req || (req.seeker_id !== user.id && req.giver_id !== user.id)) {
    return NextResponse.json({ error: "Request not found" }, { status: 404 });
  }
  if (!WITHDRAWABLE.includes(req.status)) {
    return NextResponse.json({ error: "This referral can no longer be withdrawn." }, { status: 409 });
  }

  // Conditional update: a status change made in the meantime wins, and nothing is withdrawn twice.
  const { data: claimed, error } = await supabase
    .from("referral_requests")
    .update({ status: "withdrawn" })
    .eq("id", req.id)
    .in("status", WITHDRAWABLE)
    .select("id")
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!claimed) return NextResponse.json({ error: "This referral can no longer be withdrawn." }, { status: 409 });
  if (req.thread_id) after(() => signalThread(req.thread_id));

  const byGiver = user.id === req.giver_id;
  const otherId = byGiver ? req.seeker_id : req.giver_id;
  await notify(
    otherId,
    "Referral withdrawn",
    `The referral at ${req.company} was withdrawn by the ${byGiver ? "professional" : "candidate"}.`,
    "/referrals"
  );

  return NextResponse.json({ ok: true, status: "withdrawn" });
}
