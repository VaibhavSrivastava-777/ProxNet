import { after, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { isUuid } from "@/lib/chat/ids";
import { signalThread } from "@/lib/chat/signal";

/** Marks the thread read up to a message the reader has had on screen. Never moves backwards. */
export async function POST(request: Request, { params }: { params: Promise<{ threadId: string }> }) {
  const { threadId } = await params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { messageId } = await request.json().catch(() => ({}));
  if (!isUuid(threadId) || !isUuid(messageId)) {
    return NextResponse.json({ error: "Invalid message" }, { status: 400 });
  }

  const supabase = createAdminClient();
  const { data: participant } = await supabase
    .from("job_participants")
    .select("id, last_read_at")
    .eq("thread_id", threadId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!participant) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { data: message } = await supabase
    .from("job_messages")
    .select("created_at")
    .eq("id", messageId)
    .eq("thread_id", threadId)
    .maybeSingle();
  if (!message) return NextResponse.json({ error: "Message not found" }, { status: 404 });

  const update = supabase
    .from("job_participants")
    .update({ last_read_at: message.created_at })
    .eq("id", participant.id);
  const { data: moved, error } = await (
    participant.last_read_at === null
      ? update.is("last_read_at", null)
      : update.lt("last_read_at", message.created_at)
  ).select("id");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // The chat is on screen, so its bell notifications are done.
  await supabase
    .from("in_app_notifications")
    .update({ is_read: true })
    .eq("user_id", user.id)
    .eq("url", `/jobs/chat/${threadId}`)
    .eq("is_read", false);

  if (moved && moved.length > 0) after(() => signalThread(threadId));
  return NextResponse.json({ ok: true });
}
