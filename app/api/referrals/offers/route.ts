import { connection, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createGiverOffer } from "@/lib/referral-offers";

/** Verified giver offers a referral for one role to an open-to-referrals candidate (PRD v2, B3). */
export async function POST(request: Request) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const result = await createGiverOffer({
    giverId: user.id,
    candidateId: typeof body.candidateId === "string" ? body.candidateId : "",
    roleTitle: typeof body.roleTitle === "string" ? body.roleTitle.trim() : "",
    note: typeof body.note === "string" ? body.note.trim() : "",
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ ok: true, id: result.id });
}
