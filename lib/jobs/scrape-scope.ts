import type { SupabaseClient } from "@supabase/supabase-js";
import { WORK_EMAIL_REVERIFY_DAYS } from "../work-email-freshness";

/**
 * Lowercased names of verified ProxNet companies: those with at least one active, unblocked
 * professional whose work email verification is still fresh. Scrapers run only for these.
 * (Name kept for existing callers; it no longer includes unverified members.)
 */
export async function getMemberCompanyKeys(supabase: SupabaseClient): Promise<Set<string>> {
  const cutoff = new Date(Date.now() - WORK_EMAIL_REVERIFY_DAYS * 86400000).toISOString();
  const { data } = await supabase
    .from("users")
    .select("company")
    .eq("is_active", true)
    .eq("is_blocked", false)
    .not("company", "is", null)
    .gte("work_email_verified_at", cutoff)
    .limit(20000);
  return new Set(
    (data || [])
      .map((r) => (r.company as string | null)?.trim().toLowerCase())
      .filter((c): c is string => !!c)
  );
}

/** True when this company has a verified professional. Other companies are never scraped. */
export async function isMemberCompany(supabase: SupabaseClient, companyName: string): Promise<boolean> {
  return (await getMemberCompanyKeys(supabase)).has(companyName.trim().toLowerCase());
}

export interface StoredJobRef {
  url: string;
  title: string;
  posted_at: string | null;
}

/**
 * Every stored posting for one company, at any age, paged past the 1000-row API cap.
 * Used for dedupe: a posting already saved must never be upserted again, because
 * re-upserting rewrites created_at and makes old jobs look new in the daily digest.
 */
export async function fetchAllStoredJobsForCompany(
  supabase: SupabaseClient,
  companyName: string
): Promise<StoredJobRef[]> {
  const out: StoredJobRef[] = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from("scraped_jobs")
      .select("url, title, posted_at")
      .ilike("company", companyName)
      .range(from, from + pageSize - 1);
    if (error) {
      console.warn(`[scrape] Dedupe lookup failed for ${companyName}:`, error.message);
      break;
    }
    const rows = (data || []) as StoredJobRef[];
    out.push(...rows);
    if (rows.length < pageSize) break;
  }
  return out;
}
