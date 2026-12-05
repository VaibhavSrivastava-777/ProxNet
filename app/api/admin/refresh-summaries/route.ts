import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCompanyDirectory } from "@/lib/referrals";
import { refreshReferralProfile } from "@/lib/professional-summary";

export const maxDuration = 300;

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 25;

/**
 * Rewrites the anonymous summary and referral embedding for active profiles (admin only).
 *
 * Query params:
 *   limit  profiles per call (default 10, max 25). Each one makes two model calls.
 *   after  user id cursor from the previous response's nextAfter
 *
 * Returns { count, failed, total, done, nextAfter }. Call again with nextAfter until done is true.
 * A profile whose summary cannot be written is saved with an empty summary, as intended.
 */
export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const url = new URL(request.url);
  const requested = Number.parseInt(url.searchParams.get("limit") ?? "", 10);
  const limit = Number.isFinite(requested) ? Math.min(Math.max(requested, 1), MAX_LIMIT) : DEFAULT_LIMIT;
  const after = url.searchParams.get("after");

  const supabase = createAdminClient();
  let query = supabase
    .from("users")
    .select("id, full_name, company, job_title, tags, about, professional_bio, resume_text")
    .eq("is_active", true)
    .eq("is_blocked", false)
    .order("id", { ascending: true })
    .limit(limit);
  if (after) query = query.gt("id", after);

  const { data: users, error } = await query;
  if (error || !users) return NextResponse.json({ error: "Error fetching users" }, { status: 500 });

  const companyNames = (await getCompanyDirectory()).map((c) => c.name);
  let count = 0;
  let failed = 0;

  for (const user of users) {
    try {
      const fields = await refreshReferralProfile(user, companyNames);
      if (!fields) {
        // The model was unavailable: the stored summary is kept, and this profile counts as not refreshed.
        failed++;
        continue;
      }
      const { error: updateError } = await supabase.from("users").update(fields).eq("id", user.id);
      if (updateError) failed++;
      else count++;
    } catch (err) {
      console.error("Summary refresh failed for", user.id, err);
      failed++;
    }
  }

  const done = users.length < limit;
  return NextResponse.json({
    success: true,
    count,
    failed,
    total: users.length,
    done,
    nextAfter: done ? null : users[users.length - 1].id,
  });
}
