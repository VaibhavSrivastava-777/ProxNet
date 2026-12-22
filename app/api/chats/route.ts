import { connection, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { getChatList } from "@/lib/chat/list";

/** The signed-in user's referral chats. */
export async function GET() {
  await connection();
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    return NextResponse.json({ chats: await getChatList(user.id) }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[chats] Could not load the list:", err);
    return NextResponse.json({ error: "Could not load your chats." }, { status: 500 });
  }
}
