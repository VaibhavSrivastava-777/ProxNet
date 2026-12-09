import { connection, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { getMatchesForSeeker } from "@/lib/referral-matches";

/** Seeker's Matches feed: roles with verified insiders, ranked by resume fit (UX review section 5, item 11). */
export async function GET() {
  await connection();
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json(await getMatchesForSeeker(user.id));
}
