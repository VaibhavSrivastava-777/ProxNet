import * as dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
dotenv.config({ path: ".env" });

import { createAdminClient } from "../lib/supabase/admin";
import { buildRoleText, embedRoles } from "../lib/referrals-fit";

/**
 * Fills scraped_jobs.role_embedding (the vector used for referral fit) for postings that do not have one.
 * New postings get it at scrape time; this covers older rows so fit scores are available on first load.
 * Run: npm run backfill:role-embeddings [-- --limit=2000]
 */
async function run() {
  if (!process.env.OPENAI_API_KEY) {
    console.error("Missing OPENAI_API_KEY");
    process.exit(1);
  }
  const limitArg = process.argv.find((a) => a.startsWith("--limit="));
  const limit = limitArg ? Math.max(1, parseInt(limitArg.split("=")[1], 10) || 2000) : 2000;
  const supabase = createAdminClient();

  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const { data: jobs, error } = await supabase
    .from("scraped_jobs")
    .select("id, title, description")
    .is("role_embedding", null)
    .gte("posted_at", since)
    .order("posted_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  console.log(`Postings from the last 30 days without a role embedding: ${jobs?.length ?? 0}`);

  let done = 0;
  for (let i = 0; i < (jobs?.length ?? 0); i += 50) {
    const chunk = (jobs ?? []).slice(i, i + 50);
    const vectors = await embedRoles(chunk.map((j) => buildRoleText((j.title as string) ?? "", j.description as string | null)));
    await Promise.all(
      chunk.map((j, k) => {
        const vec = vectors[k];
        if (!vec) return null;
        done += 1;
        return supabase.from("scraped_jobs").update({ role_embedding: vec }).eq("id", j.id as string);
      })
    );
    console.log(`  ${Math.min(i + 50, jobs?.length ?? 0)} / ${jobs?.length ?? 0}`);
  }
  console.log(`Embedded ${done}.`);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
