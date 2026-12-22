import { withoutHiddenName } from "@/lib/name-visibility";
import { connection, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { cardSkills } from "@/lib/referrals-card";
import { getProfileStrengths, STRENGTHS_BATCH } from "@/lib/profile-strengths";

/**
 * Summary, tags and resume-based strengths for named professionals (Companies tab).
 * Body: { userIds: string[] } (up to 12). Strengths come from the submitted resume; tags are shown separately.
 */
export async function POST(request: Request) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const ids: string[] = Array.isArray(body.userIds)
    ? body.userIds.filter((x: unknown): x is string => typeof x === "string").slice(0, STRENGTHS_BATCH)
    : [];
  if (ids.length === 0) return NextResponse.json({ details: {} });

  const supabase = createAdminClient();
  const [{ data: rows }, strengths] = await Promise.all([
    supabase.from("users").select("id, full_name, visibility, anonymous_summary, tags").in("id", ids).eq("is_active", true).eq("is_blocked", false),
    getProfileStrengths(ids),
  ]);
  const details: Record<string, { summary: string | null; tags: string[]; strengths: string[] }> = {};
  for (const r of rows ?? []) {
    details[r.id as string] = {
      summary: withoutHiddenName(((r.anonymous_summary as string | null) ?? "").trim(), r) || null,
      tags: cardSkills(r.tags),
      strengths: (strengths[r.id as string] ?? []).map((s) => withoutHiddenName(s, r)),
    };
  }
  return NextResponse.json({ details }, { headers: { "Cache-Control": "no-store" } });
}
