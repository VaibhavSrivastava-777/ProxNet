import { connection, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { getMatchesForSeeker } from "@/lib/referral-matches";

/** Seeker's Matches feed: roles with verified insiders, ranked by resume fit (UX review section 5, item 11). */
export async function GET(request: Request) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const sp = new URL(request.url).searchParams;
  const offset = Number.parseInt(sp.get("offset") ?? "0", 10) || 0;
  const limit = Number.parseInt(sp.get("limit") ?? "8", 10) || 8;
  return NextResponse.json(await getMatchesForSeeker(user.id, { offset, limit }));
}
