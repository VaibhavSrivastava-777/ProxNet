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

/** Top-level domains a company could plausibly own in another country. Others (.xyz, .top) are never auto-linked. */
const TRUSTED_SUFFIXES = new Set([
  "com", "net", "org", "in", "co.in", "net.in", "org.in", "uk", "co.uk", "de", "fr", "sg", "com.sg",
  "ae", "ca", "au", "com.au", "jp", "co.jp", "ie", "nl", "ch", "se", "es", "it", "hk", "com.hk", "my", "com.my",
]);

/** "hsbc.co.in" -> { label: "hsbc", suffix: "co.in" }. Null when the domain has no company label. */
function splitBrand(domain: string): { label: string; suffix: string } | null {
  const candidates = domainCandidates(domain);
  const registrable = candidates[candidates.length - 1];
  if (!registrable) return null;
  const parts = registrable.split(".");
  if (parts.length < 2) return null;
  return { label: parts[0], suffix: parts.slice(1).join(".") };
}

/**
 * True when two domains carry the same brand label under trusted suffixes: hsbc.com and hsbc.co.in.
 * This lets a company's second country domain link to it. It is not a proof of ownership, so
 * look-alike suffixes (hsbc.xyz) are refused.
 */
export function isSameBrandDomain(a: string, b: string): boolean {
  const x = splitBrand(a);
  const y = splitBrand(b);
  if (!x || !y) return false;
  return x.label === y.label && x.label.length >= 3 && TRUSTED_SUFFIXES.has(x.suffix) && TRUSTED_SUFFIXES.has(y.suffix);
}

/**
 * The company registered for this work-email domain: its primary domain or an extra one. Subdomains
 * resolve to the parent's company, so someone on gds.ey.com joins the company registered for ey.com.
 */
export async function findCompanyByDomain(
  supabase: SupabaseClient,
  domain: string
): Promise<{ name: string; domain: string } | null> {
  for (const candidate of domainCandidates(domain)) {
    const { data } = await supabase.from("companies").select("name, domain").ilike("domain", candidate).maybeSingle();
    if (data) return { name: data.name as string, domain: (data.domain as string) ?? candidate };

    // Extra domain recorded for a company (ignored when the table does not exist yet).
    const { data: extra } = await supabase.from("company_domains").select("name_key").eq("domain", candidate).maybeSingle();
    if (extra?.name_key) {
      const { data: owner } = await supabase.from("companies").select("name, domain").eq("name_key", extra.name_key).maybeSingle();
      if (owner) return { name: owner.name as string, domain: candidate };
    }
  }
  return null;
}

/** Records an extra work-email domain for a company. Safe to repeat. */
export async function addCompanyDomain(supabase: SupabaseClient, nameKey: string, domain: string): Promise<void> {
  await supabase
    .from("company_domains")
    .upsert({ domain: domain.toLowerCase(), name_key: nameKey }, { onConflict: "domain", ignoreDuplicates: true });
}

/**
 * Company for a work-email domain: an exact or parent-domain match first, then a single company whose
 * primary domain is the same brand under a trusted suffix (hsbc.co.in finds hsbc.com). A brand match is
 * recorded as an extra domain so the next person on it matches directly.
 */
export async function resolveCompanyForDomain(
  supabase: SupabaseClient,
  domain: string
): Promise<{ name: string; domain: string } | null> {
  const direct = await findCompanyByDomain(supabase, domain);
  if (direct) return direct;

  const brand = splitBrand(domain);
  if (!brand || brand.label.length < 3 || !TRUSTED_SUFFIXES.has(brand.suffix)) return null;

  const { data } = await supabase.from("companies").select("name, name_key, domain").ilike("domain", `${brand.label}.%`).limit(5);
  const matches = (data ?? []).filter((c) => c.domain && isSameBrandDomain(c.domain as string, domain));
  if (matches.length !== 1) return null; // none, or ambiguous: ask the person to name the company

  await addCompanyDomain(supabase, matches[0].name_key as string, domain);
  return { name: matches[0].name as string, domain };
}
