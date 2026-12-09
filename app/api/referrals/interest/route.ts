import { connection, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeCompany } from "@/lib/referrals";

/** "Notify me" when someone verified joins this company (UX review section 5). */
export async function POST(request: Request) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const company = typeof body?.company === "string" ? body.company.trim() : "";
  const on = body?.on !== false;
  const key = normalizeCompany(company);
  if (!key) return NextResponse.json({ error: "Choose a company." }, { status: 400 });

  const supabase = createAdminClient();
  if (on) {
    const { error } = await supabase
      .from("company_interest")
      .upsert({ user_id: user.id, company_key: key, company }, { onConflict: "user_id,company_key" });
    if (error) return NextResponse.json({ error: "Could not save. Try again." }, { status: 500 });
  } else {
    await supabase.from("company_interest").delete().eq("user_id", user.id).eq("company_key", key);
  }
  return NextResponse.json({ ok: true, interested: on });
}
