import { connection, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { getUnreadTotal } from "@/lib/chat/list";

/** Unread referral chat messages, for the navigation badge. */
export async function GET() {
  await connection();
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    return NextResponse.json({ unread: await getUnreadTotal(user.id) }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[chats] Could not count unread messages:", err);
    return NextResponse.json({ error: "Could not count unread messages." }, { status: 500 });
  }
}
