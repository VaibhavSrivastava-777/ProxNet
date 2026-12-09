import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Giver response signals (UX review section 11 and item 19), from requests a giver received
 * as a seeker-initiated request in the last 90 days. Shown only when there is enough history.
 */
export const SIGNAL_WINDOW_DAYS = 90;
export const MIN_RESPONSES_FOR_RATE = 2;

const RESPONDED = ["accepted", "declined", "referral_posted", "completed"];

export type GiverSignal = {
  responded: number;
  received: number;
  /** 0 to 1, or null when there are too few requests to show a rate. */
  responseRate: number | null;
  /** Median hours from request to accept, or null when nothing was accepted. */
  medianResponseHours: number | null;
  lastActiveAt: string | null;
};

export async function getGiverSignals(supabase: SupabaseClient, giverIds: string[]): Promise<Map<string, GiverSignal>> {
  const out = new Map<string, GiverSignal>();
  if (giverIds.length === 0) return out;

  const since = new Date(Date.now() - SIGNAL_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const [{ data: requests }, { data: users }] = await Promise.all([
    supabase
      .from("referral_requests")
      .select("giver_id, status, created_at, accepted_at")
      .in("giver_id", giverIds)
      .neq("direction", "giver_initiated")
      .neq("status", "withdrawn")
      .gte("created_at", since)
      .limit(5000),
    supabase.from("users").select("id, last_active_at").in("id", giverIds),
  ]);

  const lastActive = new Map((users ?? []).map((u) => [u.id as string, (u.last_active_at as string | null) ?? null]));
  const acceptHours = new Map<string, number[]>();
  const counts = new Map<string, { received: number; responded: number }>();

  for (const r of requests ?? []) {
    const id = r.giver_id as string;
    const c = counts.get(id) ?? { received: 0, responded: 0 };
    c.received += 1;
    if (RESPONDED.includes(r.status as string)) c.responded += 1;
    counts.set(id, c);
    if (r.accepted_at && r.created_at) {
      const hours = (new Date(r.accepted_at as string).getTime() - new Date(r.created_at as string).getTime()) / 3600000;
      if (hours >= 0) acceptHours.set(id, [...(acceptHours.get(id) ?? []), hours]);
    }
  }

  for (const id of giverIds) {
    const c = counts.get(id) ?? { received: 0, responded: 0 };
    const hours = (acceptHours.get(id) ?? []).sort((a, b) => a - b);
    out.set(id, {
      responded: c.responded,
      received: c.received,
      responseRate: c.received >= MIN_RESPONSES_FOR_RATE ? c.responded / c.received : null,
      medianResponseHours: hours.length ? Math.round(hours[Math.floor(hours.length / 2)] * 10) / 10 : null,
      lastActiveAt: lastActive.get(id) ?? null,
    });
  }
  return out;
}

/** "Usually replies in ~1 day" style copy from a median in hours. */
export function replyTimeLabel(hours: number | null): string | null {
  if (hours === null) return null;
  if (hours < 24) return "Usually replies within a day";
  const days = Math.round(hours / 24);
  return `Usually replies in about ${days} day${days === 1 ? "" : "s"}`;
}

/** Tenure in the current role, as a short label: "2 yrs", "8 mo". Null when the start date is unknown. */
export function tenureLabel(startedOn: string | null | undefined, now: number = Date.now()): string | null {
  if (!startedOn) return null;
  const start = Date.parse(startedOn);
  if (Number.isNaN(start) || start > now) return null;
  const months = Math.floor((now - start) / (30.44 * 24 * 60 * 60 * 1000));
  if (months < 1) return "< 1 mo";
  if (months < 12) return `${months} mo`;
  const years = Math.floor(months / 12);
  return `${years} yr${years === 1 ? "" : "s"}`;
}
