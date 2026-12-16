import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Lowercased company names of every user with a company set.
 * Scrapers only run for these companies (ProxNet members), never for the wider network.
 */
export async function getMemberCompanyKeys(supabase: SupabaseClient): Promise<Set<string>> {
  const { data } = await supabase.from("users").select("company").not("company", "is", null);
  return new Set(
    (data || [])
      .map((r) => (r.company as string | null)?.trim().toLowerCase())
      .filter((c): c is string => !!c)
  );
}

/** True when at least one ProxNet member lists this company. Non-member companies are never scraped. */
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
