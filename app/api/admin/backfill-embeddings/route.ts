import { NextResponse } from "next/server";
import { buildProfileEmbeddingText } from "@/lib/profile-embedding-text";
import { getAdminSession } from "@/lib/admin-session";
import { createAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 300;

const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 100;

/**
 * Generates profile embeddings in batches (admin only).
 *
 * Query params:
 *   all    "true" regenerates every active profile; otherwise only profiles with no embedding
 *   limit  profiles per call (default 25, max 100)
 *   after  user id cursor from the previous response's nextAfter
 *
 * Returns { success, count, failed, total, done, nextAfter }. Call again with nextAfter until done is true.
 */
export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const OPENAI_KEY = process.env.OPENAI_API_KEY;
  if (!OPENAI_KEY) return NextResponse.json({ error: "Missing OpenAI Key" }, { status: 500 });

  const url = new URL(request.url);
  const all = url.searchParams.get("all") === "true";
  const requested = Number.parseInt(url.searchParams.get("limit") ?? "", 10);
  const limit = Number.isFinite(requested) ? Math.min(Math.max(requested, 1), MAX_LIMIT) : DEFAULT_LIMIT;
  const after = url.searchParams.get("after");

  const supabase = createAdminClient();
  let query = supabase
    .from("users")
    .select("id, company, job_title, about, resume_text")
    .eq("is_active", true)
    .order("id", { ascending: true })
    .limit(limit);
  if (!all) query = query.is("embedding", null);
  if (after) query = query.gt("id", after);

  const { data: users, error } = await query;
  if (error || !users) return NextResponse.json({ error: "Error fetching users" }, { status: 500 });

  let count = 0;
  let failed = 0;

  for (const user of users) {
    const denseContext = user.resume_text ? `Resume: ${user.resume_text}` : `About: ${user.about || "None"}`;
    const textToEmbed = buildProfileEmbeddingText(user.job_title, denseContext);

    try {
      const oaiRes = await fetch("https://api.openai.com/v1/embeddings", {
        method: "POST",
        headers: { Authorization: `Bearer ${OPENAI_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ input: textToEmbed, model: "text-embedding-3-small" }),
      });
      const embedding = oaiRes.ok ? (await oaiRes.json()).data?.[0]?.embedding : null;
      const { error: updateError } = embedding
        ? await supabase.from("users").update({ embedding }).eq("id", user.id)
        : { error: new Error("No embedding returned") };
      if (updateError) failed++;
      else count++;
    } catch (e) {
      console.error("Backfill failed for", user.id, e);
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
