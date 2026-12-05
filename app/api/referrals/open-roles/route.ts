import { connection, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { escapeLike } from "@/lib/supabase/escape-like";
import { ROLE_WINDOW_DAYS } from "@/lib/referrals";

// The scraper refreshes each listing's created_at every time it sees the posting. Roles it has not seen for this long are dropped.
export const ROLE_FRESH_DAYS = 7;

/** Open roles at the giver's own company (scraped listings), for the role picker (PRD v2, B1). */
export async function GET() {
  await connection();
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = createAdminClient();
  const { data: me } = await supabase
    .from("users")
    .select("company, work_email_verified_at")
    .eq("id", user.id)
    .single();
  if (!me?.work_email_verified_at || !me.company?.trim()) {
    return NextResponse.json({ error: "Verify your work email to see your company's roles." }, { status: 403 });
  }

  // Postings from the last 30 days that the scraper has seen recently. The giver's company is an existing ProxNet company.
  const since = new Date(Date.now() - ROLE_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const seenSince = new Date(Date.now() - ROLE_FRESH_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await supabase
    .from("scraped_jobs")
    .select("id, title, location, url, posted_at, created_at")
    .ilike("company", escapeLike(me.company.trim()))
    .gte("posted_at", since)
    .gte("created_at", seenSince)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // One entry per role: the same posting is often stored under several URLs.
  const seen = new Set<string>();
  const roles = (data ?? [])
    .filter((r) => {
      const key = `${(r.title ?? "").trim().toLowerCase()}|${(r.location ?? "").trim().toLowerCase()}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 30)
    .map(({ created_at: _seen, ...r }) => r);

  return NextResponse.json({ roles }, { headers: { "Cache-Control": "no-store" } });
}
