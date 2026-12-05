import { connection, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";

/** Profile stat cards: referrals this user has submitted as the giver (posted or confirmed). */
export async function GET() {
  await connection();
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = createAdminClient();
  const { count, error } = await supabase
    .from("referral_requests")
    .select("id", { count: "exact", head: true })
    .eq("giver_id", user.id)
    .in("status", ["referral_posted", "completed"]);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ referralsMade: count ?? 0 });
}
