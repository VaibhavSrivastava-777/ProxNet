import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-session";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = createAdminClient();
  const OPENAI_KEY = process.env.OPENAI_API_KEY;

  if (!OPENAI_KEY) return NextResponse.json({ error: "Missing OpenAI Key" }, { status: 500 });

  // Default: only profiles with no embedding yet. ?all=true regenerates every profile (e.g. after changing the text used).
  // Batches: ?limit=25 (max 100) per call, and ?after=<id> from the previous response's nextAfter.
  // Repeat until done is false, so one call never runs long enough to time out.
  const params = new URL(request.url).searchParams;
  const regenerateAll = params.get("all") === "true";
  const limit = Math.min(100, Math.max(1, Number(params.get("limit")) || 25));
  const after = params.get("after");

  let query = supabase
    .from("users")
    .select("id, full_name, company, job_title, about, resume_text")
    .eq("is_active", true)
    .order("id", { ascending: true })
    .limit(limit + 1);
  if (!regenerateAll) query = query.is("embedding", null);
  if (after) query = query.gt("id", after);
  const { data: fetched, error } = await query;

  if (error || !fetched) return NextResponse.json({ error: "Error fetching users" }, { status: 500 });
  const hasMore = fetched.length > limit;
  const users = fetched.slice(0, limit);

  let successCount = 0;

  for (const user of users) {
    const denseContext = user.resume_text ? `Resume: ${user.resume_text}` : `About: ${user.about || "None"}`;
    const textToEmbed = `Company: ${user.company || "None"}\nRole: ${user.job_title || "None"}\n${denseContext}`.slice(0, 8000);

    try {
      const oaiRes = await fetch("https://api.openai.com/v1/embeddings", {
        method: "POST",
        headers: { "Authorization": `Bearer ${OPENAI_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ input: textToEmbed, model: "text-embedding-3-small" })
      });

      if (oaiRes.ok) {
        const oaiData = await oaiRes.json();
        const embedding = oaiData.data?.[0]?.embedding;
        if (embedding) {
          const { error: updateError } = await supabase.from("users").update({ embedding }).eq("id", user.id);
          if (!updateError) successCount++;
        }
      }
    } catch (e) {
      console.error("Backfill failed for", user.id, e);
    }
  }

  return NextResponse.json({
    success: true,
    count: successCount,
    total: users.length,
    done: !hasMore,
    nextAfter: hasMore ? users[users.length - 1]?.id ?? null : null,
  });
}
