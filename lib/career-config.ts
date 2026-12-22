import { createAdminClient } from "@/lib/supabase/admin";
import { discoverAts } from "@/lib/ats-discovery";
import { findCareersByWebSearch } from "@/lib/careers-search";
import { escapeLike } from "@/lib/supabase/escape-like";
import { WORK_EMAIL_REVERIFY_DAYS } from "@/lib/work-email-freshness";

/**
 * Onboards a company the moment a professional verifies it through work-email OTP.
 * Runs after the response is sent.
 *
 * 1. Find the careers page first: known boards and ATS probes, then a web-search agent
 *    (Firecrawl search, Claude picks the official page). Nothing is guessed.
 * 2. Crawl straight away for postings from the last 30 days in India or Remote-India, instead of
 *    waiting for the next daily run.
 *
 * An admin-mapped portal is never overwritten. A company already crawled once is left to the
 * daily run. If no portal is found the company is stored as "none" for an admin to fill in.
 */
export async function ensureCareerPortalForCompany(rawName: string, origin?: string): Promise<void> {
  const name = rawName.trim();
  if (name.length < 2) return;

  const supabase = createAdminClient();
  const { data: existing } = await supabase
    .from("company_ats_config")
    .select("id, provider, last_scraped_at")
    .ilike("company_name", name)
    .maybeSingle();

  // A company that was already crawled is left to the daily run, unless this is its first verified
  // professional: then it becomes a verified company now and gets a fresh crawl straight away.
  const firstVerified = (await countVerifiedAt(supabase, name)) <= 1;
  if (existing && existing.provider !== "none" && existing.last_scraped_at && !firstVerified) return;

  let mapped = !!existing && existing.provider !== "none";

  if (!mapped) {
    const found =
      (await discoverAts(name).catch(() => null)) ??
      (await findCareersByWebSearch(name).catch((e: unknown) => {
        console.warn(`[career-config] Web search for ${name} failed:`, e instanceof Error ? e.message : e);
        return null;
      }));

    if (found && found.provider && found.provider !== "none") {
      const values = {
        provider: found.provider,
        board_token_or_url: found.board,
        scrape_notes: "Auto-discovered when the company became verified",
      };
      if (existing) {
        await supabase.from("company_ats_config").update(values).eq("id", existing.id);
      } else {
        await supabase.from("company_ats_config").insert({ company_name: name, ...values });
      }
      mapped = true;
    } else if (!existing) {
      // Not found: keep it unmapped for an admin. No URL is guessed.
      await supabase.from("company_ats_config").insert({
        company_name: name,
        provider: "none",
        board_token_or_url: "none",
        scrape_notes: "Verified company; career portal not found automatically; admin to add the real careers URL",
      });
    }
  }

  if (mapped) await crawlCompanyNow(name, origin);
}

/** Active, unblocked professionals at the company whose work-email verification is still fresh. */
async function countVerifiedAt(supabase: ReturnType<typeof createAdminClient>, name: string): Promise<number> {
  const cutoff = new Date(Date.now() - WORK_EMAIL_REVERIFY_DAYS * 86400000).toISOString();
  const { count } = await supabase
    .from("users")
    .select("id", { count: "exact", head: true })
    .ilike("company", escapeLike(name))
    .eq("is_active", true)
    .eq("is_blocked", false)
    .gte("work_email_verified_at", cutoff);
  return count ?? 0;
}

/** Runs the network scraper for one company in its own function invocation (own time limit). */
async function crawlCompanyNow(name: string, origin?: string): Promise<void> {
  const secret = process.env.CRON_SECRET?.trim();
  const base = origin || process.env.NEXT_PUBLIC_SITE_URL || "https://www.proxnet.in";
  if (!secret) {
    console.warn(`[career-config] CRON_SECRET not set; ${name} will be crawled by the next daily run.`);
    return;
  }
  const url = `${base.replace(/\/$/, "")}/api/cron/scrape-network-and-competitors?company=${encodeURIComponent(name)}&limit=1`;
  try {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(58000) });
    console.log(`[career-config] Immediate crawl for ${name}: HTTP ${res.status}`);
  } catch (e) {
    console.warn(`[career-config] Immediate crawl for ${name} did not finish:`, e instanceof Error ? e.message : e);
  }
}
