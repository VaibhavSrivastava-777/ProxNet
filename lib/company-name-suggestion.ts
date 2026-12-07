/**
 * Suggests a company name from a work-email domain, for the professional to confirm or edit.
 * It is only a suggestion: a domain is not always the company name (for example tcs.com),
 * so the saved name always comes from the professional.
 *
 * Examples: dell.com -> "Dell", mail.dell.com -> "Dell", acme-labs.co.in -> "Acme Labs".
 */
const SECOND_LEVEL_LABELS = new Set(["co", "com", "net", "org", "ac", "gov", "edu"]);

export function suggestCompanyName(domain: string | null | undefined): string {
  const d = (domain ?? "").trim().toLowerCase().replace(/^www\./, "");
  const parts = d.split(".").filter(Boolean);
  if (parts.length < 2) return "";

  const tld = parts[parts.length - 1];
  const second = parts[parts.length - 2];
  // Country domains such as co.in or com.au: the company label sits one level further left.
  const label =
    tld.length === 2 && SECOND_LEVEL_LABELS.has(second) && parts.length >= 3
      ? parts[parts.length - 3]
      : second;

  if (!label || label.length < 2) return "";

  return label
    .split("-")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}
