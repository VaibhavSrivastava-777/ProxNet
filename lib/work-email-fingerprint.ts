import { createHmac } from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Work-email addresses are not stored. A keyed fingerprint takes their place, in the same column and
 * with the domain kept: "fp_<64 hex>@acme.com". The same address always gives the same fingerprint, so
 * one address still cannot verify two accounts, but nobody can read the address back from it.
 */
const FINGERPRINT = /^fp_[0-9a-f]{64}@/;

export function isWorkEmailFingerprint(value: string | null | undefined): boolean {
  return FINGERPRINT.test(value ?? "");
}

export function fingerprintWorkEmail(rawEmail: string): string {
  const secret = process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET;
  if (!secret) throw new Error("Missing NEXTAUTH_SECRET");
  const email = rawEmail.trim().toLowerCase();
  const hash = createHmac("sha256", secret).update(`work-email|${email}`).digest("hex");
  return `fp_${hash}@${email.split("@")[1] ?? ""}`;
}

/**
 * Replaces addresses saved before fingerprints existed. Safe to repeat: rows already converted are skipped,
 * and a row that changed meanwhile is left for the next run.
 */
export async function convertStoredWorkEmails(supabase: SupabaseClient): Promise<{ users: number; codes: number; failed: number }> {
  const result = { users: 0, codes: 0, failed: 0 };
  for (const [table, column, key] of [["users", "work_email", "users"], ["email_otps", "email", "codes"]] as const) {
    const { data, error } = await supabase
      .from(table)
      .select(`id, ${column}`)
      .not(column, "is", null)
      .not(column, "like", "fp\\_%")
      .limit(1000);
    if (error) throw error;
    for (const row of (data ?? []) as unknown as Record<string, string>[]) {
      const value = row[column];
      if (isWorkEmailFingerprint(value)) continue;
      // A code still being used is matched against the stored value, so it is only converted once expired.
      let query = supabase.from(table).update({ [column]: fingerprintWorkEmail(value) }).eq("id", row.id).eq(column, value);
      if (table === "email_otps") query = query.lt("expires_at", new Date().toISOString());
      const { data: changed, error: updateErr } = await query.select("id");
      if (updateErr) result.failed++;
      else result[key] += changed?.length ?? 0;
    }
  }
  return result;
}
