import { connection, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { escapeLike } from "@/lib/supabase/escape-like";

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

  const { data, error } = await supabase
    .from("scraped_jobs")
    .select("id, title, location, url, created_at")
    .ilike("company", escapeLike(me.company.trim()))
    .order("created_at", { ascending: false })
    .limit(30);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ roles: data ?? [] });
}
