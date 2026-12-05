import { createAdminClient } from "@/lib/supabase/admin";
import { discoverAts } from "@/lib/ats-discovery";

/**
 * Sets up the career portal for a company once a professional verifies it
 * through work-email OTP. Runs after the response is sent.
 *
 * - An existing mapped portal (any provider other than "none") is never overwritten,
 *   so an admin's URL is kept.
 * - If no portal is found, the company is stored as "none" so an admin can add the URL.
 * - No careers URL is guessed.
 */
export async function ensureCareerPortalForCompany(rawName: string): Promise<void> {
  const name = rawName.trim();
  if (name.length < 2) return;

  const supabase = createAdminClient();
  const { data: existing } = await supabase
    .from("company_ats_config")
    .select("id, provider")
    .ilike("company_name", name)
    .maybeSingle();

  // Already mapped (by discovery or an admin): leave it alone.
  if (existing && existing.provider !== "none") return;

  const ats = await discoverAts(name).catch(() => null);

  if (ats && ats.provider && ats.provider !== "none") {
    const values = {
      provider: ats.provider,
      board_token_or_url: ats.board,
      scrape_notes: "Auto-discovered when a professional verified work email",
    };
    if (existing) {
      await supabase.from("company_ats_config").update(values).eq("id", existing.id);
    } else {
      await supabase.from("company_ats_config").insert({ company_name: name, ...values });
    }
    return;
  }

  // Not found: keep it unmapped for an admin, and only write a row if none exists yet.
  if (!existing) {
    await supabase.from("company_ats_config").insert({
      company_name: name,
      provider: "none",
      board_token_or_url: "none",
      scrape_notes: "Verified company; career portal not found automatically; admin to add the real careers URL",
    });
  }
}
