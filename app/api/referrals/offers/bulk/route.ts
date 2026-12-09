import { connection, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createGiverOffer } from "@/lib/referral-offers";

const MAX_BULK = 5;

/**
 * Offer one role to up to five candidates in one action (UX review item 18).
 * Each offer goes through the same rules as a single offer, including the daily cap.
 */
export async function POST(request: Request) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const candidateIds: string[] = Array.isArray(body.candidateIds)
    ? Array.from(new Set(body.candidateIds.filter((c: unknown): c is string => typeof c === "string")))
    : [];
  const roleTitle = typeof body.roleTitle === "string" ? body.roleTitle.trim() : "";
  const note = typeof body.note === "string" ? body.note.trim() : "";

  if (candidateIds.length === 0) return NextResponse.json({ error: "Choose at least one candidate." }, { status: 400 });
  if (candidateIds.length > MAX_BULK) {
    return NextResponse.json({ error: `You can offer to up to ${MAX_BULK} candidates at once.` }, { status: 400 });
  }

  let sent = 0;
  const failed: { candidateId: string; error: string }[] = [];
  for (const candidateId of candidateIds) {
    const result = await createGiverOffer({ giverId: user.id, candidateId, roleTitle, note });
    if (result.ok) {
      sent += 1;
    } else {
      failed.push({ candidateId, error: result.error });
      // The daily cap or invalid role applies to every remaining candidate, so stop early.
      if (result.status === 429 || result.status === 400) break;
    }
  }
  return NextResponse.json({ ok: failed.length === 0, sent, failed });
}
