/**
 * Referral stage timing and next-best-action rules. Pure functions, used by the API (reminder
 * cooldown) and by the Referrals screen (countdown text and action buttons).
 */

export type ReferralStatus =
  | "requested"
  | "offered"
  | "accepted"
  | "referral_posted"
  | "completed"
  | "declined"
  | "expired"
  | "withdrawn";

export type Viewer = "giver" | "seeker";

const DAY = 24 * 60 * 60 * 1000;

/** A manual reminder can be sent at most once per this many hours per referral. */
export const MANUAL_REMIND_COOLDOWN_HOURS = 24;
/** The other side must have had at least this many hours in a stage before it is worth a nudge. */
export const MANUAL_REMIND_MIN_AGE_HOURS = 24;

/**
 * Manual reminders are stored inside nudged_stages as "manual:<iso time>", so no schema change is needed.
 * The cron jobs only test for their own keys and keep every other entry, so the marker survives them.
 */
const MANUAL_PREFIX = "manual:";

export function lastManualReminder(nudgedStages: string[] | null | undefined): string | null {
  const times = (nudgedStages ?? []).filter((s) => s.startsWith(MANUAL_PREFIX)).map((s) => s.slice(MANUAL_PREFIX.length));
  return times.length ? times.sort().at(-1) ?? null : null;
}

/** nudged_stages with the old manual marker replaced by a new one. */
export function withManualReminder(nudgedStages: string[] | null | undefined, at: Date): string[] {
  return [...(nudgedStages ?? []).filter((s) => !s.startsWith(MANUAL_PREFIX)), `${MANUAL_PREFIX}${at.toISOString()}`];
}

/** Whole days between two instants, never negative. */
export function daysBetween(fromIso: string | null | undefined, to: number = Date.now()): number {
  if (!fromIso) return 0;
  return Math.max(0, Math.floor((to - new Date(fromIso).getTime()) / DAY));
}

/** Days left before an offer expires (rounded up, never below 0). Null when the stage has no expiry. */
export function daysUntil(expiresAtIso: string | null | undefined, now: number = Date.now()): number | null {
  if (!expiresAtIso) return null;
  return Math.max(0, Math.ceil((new Date(expiresAtIso).getTime() - now) / DAY));
}

export type StageClock = { label: string; tone: "ok" | "warn" | "danger" | "muted" };

/** One short line about time in the current stage. Only unanswered offers truly expire. */
export function stageClock(params: {
  status: ReferralStatus;
  stageSince: string | null | undefined;
  expiresAt: string | null | undefined;
  now?: number;
}): StageClock | null {
  const now = params.now ?? Date.now();
  const { status } = params;
  if (status === "offered" && params.expiresAt) {
    const left = daysUntil(params.expiresAt, now) ?? 0;
    if (left <= 0) return { label: "Expires today", tone: "danger" };
    return { label: `Expires in ${left} ${left === 1 ? "day" : "days"}`, tone: left <= 2 ? "danger" : left <= 4 ? "warn" : "ok" };
  }
  if (["requested", "accepted", "referral_posted"].includes(status)) {
    const age = daysBetween(params.stageSince, now);
    const label = age === 0 ? "Waiting since today" : `Waiting ${age} ${age === 1 ? "day" : "days"}`;
    return { label, tone: age >= 5 ? "warn" : "muted" };
  }
  return null;
}

export type NextAction =
  | { kind: "remind"; label: string; hint: string; to: "giver" | "seeker" }
  | { kind: "find"; label: string; hint: string }
  | { kind: "info"; label: string; hint: string };

/**
 * The single most useful next step for the person looking at this referral.
 * Actions that already have their own controls (accept, decline, post link, confirm) are returned
 * as "info" so the card tells people what to do without adding a second button.
 */
export function nextAction(params: {
  viewer: Viewer;
  status: ReferralStatus;
  direction?: "seeker_initiated" | "giver_initiated" | null;
}): NextAction | null {
  const { viewer, status } = params;
  const giverInitiated = params.direction === "giver_initiated";

  switch (status) {
    case "offered":
      // Giver's offer waiting on the candidate.
      if (viewer === "giver") {
        return { kind: "remind", to: "seeker", label: "Remind candidate", hint: "No answer yet. A nudge often gets a reply." };
      }
      return { kind: "info", label: "Accept or decline", hint: "A verified professional offered to refer you. Answer before it expires." };

    case "requested":
      if (viewer === "seeker") {
        return { kind: "remind", to: "giver", label: "Remind professional", hint: "Your request is still open. Send a gentle nudge." };
      }
      return { kind: "info", label: "Accept or decline", hint: "A candidate is waiting for your answer." };

    case "accepted":
      if (viewer === "giver") {
        return { kind: "info", label: "Post the referral link", hint: "Submit the referral, then paste the link below." };
      }
      return { kind: "remind", to: "giver", label: "Remind to submit", hint: "Accepted. Ask them to submit and post the link." };

    case "referral_posted":
      if (viewer === "seeker") {
        return { kind: "info", label: "Confirm you received it", hint: "Confirm once the referral reaches you." };
      }
      return { kind: "remind", to: "seeker", label: "Remind to confirm", hint: "The referral is posted. Ask the candidate to confirm." };

    case "declined":
    case "expired":
      if (viewer === "seeker") {
        return { kind: "find", label: "Find another professional", hint: "This one did not work out. Try someone else at the company." };
      }
      return giverInitiated
        ? { kind: "find", label: "Offer to someone else", hint: "The offer lapsed. Pick another candidate." }
        : null;

    case "completed":
    case "withdrawn":
    default:
      return null;
  }
}

/** Whether the viewer can send a manual reminder right now, and when they can next. */
export function reminderAvailability(params: {
  stageSince: string | null | undefined;
  lastRemindedAt: string | null | undefined;
  now?: number;
}): { canRemind: boolean; reason: string | null } {
  const now = params.now ?? Date.now();
  const HOUR = 60 * 60 * 1000;
  if (params.stageSince && now - new Date(params.stageSince).getTime() < MANUAL_REMIND_MIN_AGE_HOURS * HOUR) {
    return { canRemind: false, reason: "You can send a reminder after the first day." };
  }
  if (params.lastRemindedAt) {
    const next = new Date(params.lastRemindedAt).getTime() + MANUAL_REMIND_COOLDOWN_HOURS * HOUR;
    if (now < next) return { canRemind: false, reason: "Reminder sent. You can send another tomorrow." };
  }
  return { canRemind: true, reason: null };
}
