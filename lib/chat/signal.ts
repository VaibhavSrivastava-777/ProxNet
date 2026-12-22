import { createHmac } from "crypto";

/**
 * Live updates for referral chats.
 *
 * The browser has no Supabase identity (sign-in is NextAuth), so it cannot subscribe to the message
 * table. Instead the server broadcasts a signal that carries no content, and the open chat then loads
 * messages through the API, which checks access. The topic name is derived with a server-only key and
 * is given only to the people in the thread.
 */
export function threadTopic(threadId: string): string {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  return `job-chat-${createHmac("sha256", key).update(`job-chat:${threadId}`).digest("hex").slice(0, 40)}`;
}

/** Tells open chats that something changed. Best effort: open chats also refresh on a timer. */
export async function signalThread(threadId: string): Promise<void> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return;
  try {
    const res = await fetch(`${url}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: { apikey: key, "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ topic: threadTopic(threadId), event: "changed", payload: {} }] }),
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) console.error("[chat] Live signal failed:", res.status);
  } catch (err) {
    console.error("[chat] Live signal failed:", err);
  }
}
