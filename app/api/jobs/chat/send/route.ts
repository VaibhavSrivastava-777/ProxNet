import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendNotification } from "@/lib/notifications";

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { threadId, body } = await request.json();
  if (!threadId || !body) return NextResponse.json({ error: "Missing fields" }, { status: 400 });

  const supabase = createAdminClient();

  // Validate participation
  const { data: participant } = await supabase
    .from("job_participants")
    .select("alias")
    .eq("thread_id", threadId)
    .eq("user_id", user.id)
    .single();

  if (!participant) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  // Referral conversations become read-only once the referral is completed or expired.
  const { data: linkedReferral } = await supabase
    .from("referral_requests")
    .select("status")
    .eq("thread_id", threadId)
    .maybeSingle();
  if (linkedReferral && (linkedReferral.status === "completed" || linkedReferral.status === "expired" || linkedReferral.status === "withdrawn")) {
    return NextResponse.json({ error: "This referral conversation is closed." }, { status: 403 });
  }

  // Insert message
  const { data: msg, error } = await supabase
    .from("job_messages")
    .insert({
      thread_id: threadId,
      sender_id: user.id,
      body: body.trim()
    })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Get other participant to notify & transfer from
  const { data: others } = await supabase
    .from("job_participants")
    .select("user_id")
    .eq("thread_id", threadId)
    .neq("user_id", user.id);

  // Credits are no longer awarded for replies. The giver earns a credit only when
  // the seeker confirms the referral (see /api/referrals/[id]/confirm).

  if (others && others.length > 0) {
    const targetUserId = others[0].user_id;
    try {
      await sendNotification(targetUserId, {
        title: `New Message from ${participant.alias}`,
        body: body.length > 80 ? body.substring(0, 80) + "..." : body,
        url: `/jobs/chat/${threadId}`,
        data: {
          threadId,
          type: "chat_message",
          soundType: "message",
          sound: "default",
          senderAlias: participant.alias
        }
      });
    } catch (e) {
      console.error("Failed to send notification", e);
    }
  }

  return NextResponse.json({ message: msg });
}
