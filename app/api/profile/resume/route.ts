import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { refreshReferralProfile } from "@/lib/professional-summary";
import { invalidateCachedUser } from "@/lib/user-cache";

/**
 * Deletes the caller's resume (PRD v2, story A1): removes the stored file, the extracted text,
 * the resume link and the profile embedding that was built from it.
 */
export async function DELETE() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = createAdminClient();
  const { data: row, error: readErr } = await supabase
    .from("users")
    .select("resume_url")
    .eq("id", user.id)
    .single();
  if (readErr) return NextResponse.json({ error: readErr.message }, { status: 500 });

  // Upload names start with the owner's id (see parse-resume). Only delete files that belong to this user.
  const marker = "/resumes/";
  const url = row?.resume_url as string | null;
  const objectName = url && url.includes(marker) ? decodeURIComponent(url.split(marker)[1].split("?")[0]) : null;
  if (objectName && objectName.startsWith(`${user.id}-`)) {
    const { error: removeErr } = await supabase.storage.from("resumes").remove([objectName]);
    if (removeErr) return NextResponse.json({ error: removeErr.message }, { status: 500 });
  }

  const { error: updateErr } = await supabase
    .from("users")
    .update({
      resume_url: null,
      resume_text: null,
      embedding: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", user.id);
  if (updateErr) return NextResponse.json({ error: updateErr.message }, { status: 500 });

  // Rebuild the anonymous summary from what remains (about, skills, role).
  const { data: remaining } = await supabase
    .from("users")
    .select("job_title, tags, about, professional_bio, company, full_name")
    .eq("id", user.id)
    .single();
  if (remaining) {
    await supabase
      .from("users")
      .update(await refreshReferralProfile({ ...remaining, resume_text: null }))
      .eq("id", user.id);
  }

  invalidateCachedUser(user.id);
  return NextResponse.json({ ok: true });
}
