import { after, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendNotification } from "@/lib/notifications";
import { isUuid } from "@/lib/chat/ids";
import { signalThread } from "@/lib/chat/signal";
import { CLOSED_STATUSES } from "@/lib/chat/referral-stage";

export const maxDuration = 60;

const MAX_BODY = 4000;
/** How long an open chat gets to show the message before a push goes out. */
const READ_GRACE_MS = 2500;

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const input = await request.json().catch(() => ({}));
  const { threadId, id } = input;
  const body = typeof input.body === "string" ? input.body.trim() : "";
  if (!isUuid(threadId) || !body) return NextResponse.json({ error: "Missing fields" }, { status: 400 });
  // The device picks the message ID, so retrying a send whose reply was lost cannot post it twice.
  if (id !== undefined && !isUuid(id)) return NextResponse.json({ error: "Invalid message ID" }, { status: 400 });
  if (body.length > MAX_BODY) {
    return NextResponse.json({ error: `Keep messages under ${MAX_BODY} characters.` }, { status: 400 });
  }

  const supabase = createAdminClient();

  const [{ data: participants, error: partError }, { data: referral }] = await Promise.all([
    supabase.from("job_participants").select("user_id, alias").eq("thread_id", threadId),
    supabase.from("referral_requests").select("status").eq("thread_id", threadId).limit(1).maybeSingle(),
  ]);
  if (partError) return NextResponse.json({ error: "Could not send. Try again." }, { status: 500 });
  const me = participants?.find((p) => p.user_id === user.id);
  if (!me) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  // Referral conversations become read-only once the referral is completed or expired.
  if (referral && CLOSED_STATUSES.includes(referral.status)) {
    return NextResponse.json({ error: "This referral conversation is closed." }, { status: 403 });
  }

  const { data: msg, error } = await supabase
    .from("job_messages")
    .insert({ ...(id ? { id } : {}), thread_id: threadId, sender_id: user.id, body })
    .select("id, body, created_at, sender_id, thread_id")
    .single();

  if (error?.code === "23505" && id) {
    // Already saved by an earlier attempt, which also handled the notification.
    const { data: saved } = await supabase
      .from("job_messages")
      .select("id, body, created_at, sender_id, thread_id")
      .eq("id", id)
      .eq("thread_id", threadId)
      .eq("sender_id", user.id)
      .maybeSingle();
    if (!saved) return NextResponse.json({ error: "Invalid message ID" }, { status: 409 });
    return NextResponse.json({ message: saved });
  }
  if (error || !msg) {
    console.error("[chat] Could not save message:", error);
    return NextResponse.json({ error: "Could not send. Try again." }, { status: 500 });
  }

  const recipientId = participants?.find((p) => p.user_id !== user.id)?.user_id;

  // The message is saved. Everything below runs after the reply, so sending never waits for a push.
  after(async () => {
    await signalThread(threadId);
    if (!recipientId) return;

    const hasRead = async () => {
      const { data } = await supabase
        .from("job_participants")
        .select("last_read_at")
        .eq("thread_id", threadId)
        .eq("user_id", recipientId)
        .maybeSingle();
      return !!data?.last_read_at && Date.parse(data.last_read_at) >= Date.parse(msg.created_at);
    };

    // Someone looking at this chat already has the message, so they get no push or bell entry.
    await new Promise((resolve) => setTimeout(resolve, READ_GRACE_MS));
    if (await hasRead()) return;

    const url = `/jobs/chat/${threadId}`;
    try {
      await sendNotification(recipientId, {
        title: `New Message from ${me.alias}`,
        body: body.length > 80 ? body.substring(0, 80) + "..." : body,
        url,
        data: { threadId, messageId: msg.id, text: body.slice(0, 500), type: "chat_message", soundType: "message", sound: "default", senderAlias: me.alias },
      });
    } catch (e) {
      console.error("Failed to send notification", e);
    }

    // Read while the push was going out: clear the bell entry it just created.
    if (await hasRead()) {
      await supabase
        .from("in_app_notifications")
        .update({ is_read: true })
        .eq("user_id", recipientId)
        .eq("url", url)
        .eq("is_read", false);
    }
  });

  return NextResponse.json({ message: msg });
}
