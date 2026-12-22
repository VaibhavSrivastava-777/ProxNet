import { after, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { isUuid } from "@/lib/chat/ids";
import { signalThread } from "@/lib/chat/signal";

/** Two-step identity reveal for the older anonymous job chats. Referral chats already show both names. */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { threadId } = await request.json().catch(() => ({}));
  if (!isUuid(threadId)) return NextResponse.json({ error: "Missing threadId" }, { status: 400 });

  const supabase = createAdminClient();

  // Only someone in the thread may change it.
  const { data: participants, error: partError } = await supabase
    .from("job_participants")
    .select("user_id, reveal_agreed")
    .eq("thread_id", threadId);
  if (partError) return NextResponse.json({ error: partError.message }, { status: 500 });
  if (!participants?.some((p) => p.user_id === user.id)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { data: referral } = await supabase
    .from("referral_requests")
    .select("id")
    .eq("thread_id", threadId)
    .limit(1)
    .maybeSingle();
  if (referral) {
    return NextResponse.json({ error: "Names are already visible in referral chats." }, { status: 409 });
  }

  const { error: updateError } = await supabase
    .from("job_participants")
    .update({ reveal_agreed: true })
    .eq("thread_id", threadId)
    .eq("user_id", user.id);
  if (updateError) return NextResponse.json({ error: updateError.message }, { status: 500 });

  // Re-read after writing, so two people agreeing at the same moment still completes the reveal.
  const { data: latest } = await supabase.from("job_participants").select("reveal_agreed").eq("thread_id", threadId);
  const allAgreed = !!latest && latest.length > 1 && latest.every((p) => p.reveal_agreed);

  const { error: statusError } = await supabase
    .from("job_threads")
    .update({ status: allAgreed ? "revealed" : "reveal_pending" })
    .eq("id", threadId);
  if (statusError) return NextResponse.json({ error: statusError.message }, { status: 500 });

  after(() => signalThread(threadId));
  return NextResponse.json({ success: true, allAgreed });
}
