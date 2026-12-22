import { publicName } from "@/lib/name-visibility";
import { publicPhotoUrl } from "@/lib/photo-visibility";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const url = new URL(request.url);
  const q = url.searchParams.get("q")?.trim() || "";

  if (q.length < 2) {
    return NextResponse.json({ users: [] });
  }

  const supabase = createAdminClient();

  // Search users by name, company, or job_title
  const { data: users, error } = await supabase
    .from("users")
    .select("id, full_name, visibility, job_title, company, profile_photo_url")
    // Hidden names cannot be searched: a match would confirm who the person is.
    .or(`and(full_name.ilike.%${q}%,visibility->>showName.eq.true),company.ilike.%${q}%,job_title.ilike.%${q}%`)
    .limit(10);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    users: (users ?? []).map((u) => ({
      id: u.id,
      full_name: publicName(u) ?? "ProxNet member",
      job_title: u.job_title,
      company: u.company,
      profile_photo_url: publicPhotoUrl(u),
    })),
  });
}
