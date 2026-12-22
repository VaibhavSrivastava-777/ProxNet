import type { SupabaseClient } from "@supabase/supabase-js";

/** Second-level labels that belong to a country suffix (co.in, com.au, ac.uk), not to a company. */
const SECOND_LEVEL = new Set(["co", "com", "org", "net", "gov", "edu", "ac", "ltd", "plc", "nic", "res"]);

/**
 * The domain itself, then each parent, most specific first: "gds.ey.com" gives
 * ["gds.ey.com", "ey.com"]. A bare country suffix ("co.in", "com") is never a candidate.
 */
export function domainCandidates(rawDomain: string): string[] {
  const domain = rawDomain.trim().toLowerCase().replace(/\.$/, "");
  const labels = domain.split(".").filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i <= labels.length - 2; i++) {
    const rest = labels.slice(i);
    const isCountrySuffix = rest.length === 2 && SECOND_LEVEL.has(rest[0]) && rest[1].length === 2;
    if (isCountrySuffix) break;
    out.push(rest.join("."));
  }
  return out;
}

/**
 * The company registered for this work-email domain. Subdomains resolve to the parent's company,
 * so someone on gds.ey.com joins the company registered for ey.com.
 */
export async function findCompanyByDomain(
  supabase: SupabaseClient,
  domain: string
): Promise<{ name: string; domain: string } | null> {
  for (const candidate of domainCandidates(domain)) {
    const { data } = await supabase.from("companies").select("name, domain").ilike("domain", candidate).maybeSingle();
    if (data) return { name: data.name as string, domain: (data.domain as string) ?? candidate };
  }
  return null;
}
