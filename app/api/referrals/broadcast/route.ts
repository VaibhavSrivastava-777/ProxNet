import { connection, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { invalidateCachedUser } from "@/lib/user-cache";
import { getBroadcastState, runBroadcast, startBroadcast, stopBroadcast } from "@/lib/referral-broadcast";

export const maxDuration = 60;

/** The seeker's anonymous broadcast: its state, and the card professionals would see. */
export async function GET() {
  await connection();
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    return NextResponse.json({ state: await getBroadcastState(createAdminClient(), user.id) }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    // Also the case until migration 20261227 has been run: the card is then not shown.
    console.error("Broadcast state failed:", err);
    return NextResponse.json({ error: "Broadcasts are not available right now." }, { status: 503 });
  }
}

/** Starts it and runs the first check. Body: { targetRoles?, employer?, hiddenCompanies? } */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const supabase = createAdminClient();
  const result = await startBroadcast(supabase, user.id, body ?? {});
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  invalidateCachedUser(user.id);

  try {
    await runBroadcast(supabase, result.id);
  } catch (err) {
    // The broadcast is on; the daily job tries again.
    console.error("First broadcast check failed:", err);
  }
  return NextResponse.json({ state: await getBroadcastState(supabase, user.id) });
}

/** Stops it and withdraws AI requests nobody has answered. */
export async function DELETE() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = createAdminClient();
  try {
    const { withdrawn } = await stopBroadcast(supabase, user.id);
    invalidateCachedUser(user.id);
    return NextResponse.json({ withdrawn, state: await getBroadcastState(supabase, user.id) });
  } catch (err) {
    console.error("Broadcast stop failed:", err);
    return NextResponse.json({ error: "Could not stop your broadcast. Try again." }, { status: 500 });
  }
}
