import type { SupabaseClient } from "@supabase/supabase-js";

export const DIGEST_RECIPIENTS_KEY = "daily_digest_recipients";
export const DEFAULT_DIGEST_RECIPIENTS = ["ProxNet.Connect@Gmail.com"];
export const MAX_DIGEST_RECIPIENTS = 20;

const EMAIL_RE = /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/;

/**
 * Parses a comma-separated list of emails. Trims, lowercases, drops blanks and duplicates,
 * and reports anything that is not a plausible email address.
 */
export function parseEmailList(raw: string): { emails: string[]; invalid: string[] } {
  const unique = Array.from(
    new Set(raw.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean))
  );
  return {
    emails: unique.filter((e) => EMAIL_RE.test(e)),
    invalid: unique.filter((e) => !EMAIL_RE.test(e)),
  };
}

/**
 * Recipients for the Daily Pulse. Falls back to the default mailbox when nothing is saved
 * or the settings table is not available yet.
 */
export async function getDigestRecipients(supabase: SupabaseClient): Promise<string[]> {
  const { data } = await supabase
    .from("app_settings")
    .select("value")
    .eq("key", DIGEST_RECIPIENTS_KEY)
    .maybeSingle();
  const { emails } = parseEmailList((data?.value as string | undefined) ?? "");
  return emails.length > 0 ? emails.slice(0, MAX_DIGEST_RECIPIENTS) : DEFAULT_DIGEST_RECIPIENTS;
}
