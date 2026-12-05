import { connection, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";

/** Either party can mute reminders for one referral request (PRD v2, E4). */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;

  const body = await request.json().catch(() => ({}));
  if (typeof body.muted !== "boolean") {
    return NextResponse.json({ error: "muted must be true or false." }, { status: 400 });
  }

  const supabase = createAdminClient();
  const { data: req } = await supabase
    .from("referral_requests")
    .select("id, seeker_id, giver_id, nudges_muted_by")
    .eq("id", id)
    .maybeSingle();
  if (!req || (req.seeker_id !== user.id && req.giver_id !== user.id)) {
    return NextResponse.json({ error: "Request not found" }, { status: 404 });
  }

  const current: string[] = req.nudges_muted_by ?? [];
  const next = body.muted
    ? Array.from(new Set([...current, user.id]))
    : current.filter((u) => u !== user.id);

  const { error } = await supabase.from("referral_requests").update({ nudges_muted_by: next }).eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true, remindersMuted: body.muted });
}
