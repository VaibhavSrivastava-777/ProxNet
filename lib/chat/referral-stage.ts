/** Referral stage rules shown inside the chat. Pure functions, shared by the API and the UI. */

type RoleRef = { title: string; location: string | null; url: string | null };

/** Sent only to the referrer: the job asked about and the fit, or the best fits when no job was named. */
export type ReferralContext = { job: RoleRef | null; fit: number | null; roles: (RoleRef & { fit: number })[];
  /** Set when AI sent the request from an anonymous broadcast: why it picked this job, and the anonymous card. */
  ai?: { reason: string; summary: string | null; skills: string[] };
};

export type ChatReferral = {
  id: string;
  status: string;
  viewer: "giver" | "seeker";
  company: string;
  roleTitle: string | null;
  link: string | null;
  context: ReferralContext | null;
  /** The candidate's own links, for the professional who accepted them. */
  links?: { linkedin: string | null; portfolio: string | null } | null;
};

export const STAGES = ["Accepted", "Link posted", "Received"] as const;
export const CLOSED_STATUSES = ["completed", "expired", "withdrawn", "declined"];

/** How many of the three stages are done. Zero for a referral that ended without finishing. */
export function stagesDone(status: string): number {
  return status === "accepted" ? 1 : status === "referral_posted" ? 2 : status === "completed" ? 3 : 0;
}

export function stageLabel(status: string): string {
  switch (status) {
    case "accepted":
      return "Accepted";
    case "referral_posted":
      return "Link posted";
    case "completed":
      return "Received";
    case "expired":
      return "Expired";
    case "withdrawn":
      return "Withdrawn";
    default:
      return "Closed";
  }
}

/** Replaces the message box once the conversation is read-only. Null while it is open. */
export function closedText(status: string): string | null {
  if (!CLOSED_STATUSES.includes(status)) return null;
  if (status === "completed") return "Referral received. This chat is now closed.";
  if (status === "withdrawn") return "This referral was withdrawn, so the chat is closed.";
  if (status === "expired") return "This referral expired, so the chat is closed.";
  return "This chat is closed.";
}

/** Text the server posts when a referral link or code is submitted. */
export const REFERRAL_MESSAGE_PREFIX = "Referral submitted: ";

/** Only an https address opens as a link. Anything else is a code to copy. */
export function httpsUrl(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

/** Splits text into plain parts and https links, leaving sentence punctuation out of the link. */
export function linkParts(text: string): { text: string; href: string | null }[] {
  const parts: { text: string; href: string | null }[] = [];
  let at = 0;
  for (const match of text.matchAll(/https:\/\/[^\s<>"']+/gi)) {
    const raw = match[0].replace(/[.,!?;:)\]}]+$/, "");
    const href = httpsUrl(raw);
    if (!href) continue;
    if (match.index > at) parts.push({ text: text.slice(at, match.index), href: null });
    parts.push({ text: raw, href });
    at = match.index + raw.length;
  }
  if (at < text.length) parts.push({ text: text.slice(at), href: null });
  return parts;
}
