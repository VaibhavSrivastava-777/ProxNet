import type { User } from "./types";

/**
 * Short-lived, per-instance cache of the signed-in user's row.
 *
 * Every page load and tab click calls getCurrentUser(), which costs a database
 * round trip. This cache lets repeated navigations reuse the row for a few
 * seconds. Writes that change a user call invalidateCachedUser(id).
 *
 * Limits: serverless instances each keep their own cache, so a change made on one
 * instance may take up to TTL_MS to show on another.
 */
const TTL_MS = 20_000;
const MAX_ENTRIES = 500;

// On globalThis because pages and API routes are bundled separately: with a module variable each had its own copy,
// and clearing one after a save left the other out of date.
const holder = globalThis as unknown as { __proxnetUserCache?: Map<string, { at: number; user: User }> };
const cache = (holder.__proxnetUserCache ??= new Map());

export function getCachedUser(id: string): User | null {
  const entry = cache.get(id);
  if (!entry) return null;
  if (Date.now() - entry.at > TTL_MS) {
    cache.delete(id);
    return null;
  }
  // Return a copy so callers that mutate the object do not change the cached row.
  return structuredClone(entry.user);
}

export function setCachedUser(id: string, user: User): void {
  if (cache.size >= MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(id, { at: Date.now(), user: structuredClone(user) });
}

export function invalidateCachedUser(id: string | null | undefined): void {
  if (id) cache.delete(id);
}
