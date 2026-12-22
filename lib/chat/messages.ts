/** Client-side message list rules for the referral chat. Pure functions, no React. */

export type LocalState = "sending" | "sent" | "failed";

export type ChatMessage = {
  id: string;
  body: string;
  created_at: string;
  isOwn: boolean;
  isSystem?: boolean;
  /** Set only on messages written on this device that the server list has not returned yet. */
  local?: LocalState;
  error?: string;
};

export type Receipt = "sending" | "failed" | "sent" | "seen";

/** Server list plus this device's messages the server has not returned yet. IDs match, so no duplicates. */
export function mergeMessages(server: ChatMessage[], current: ChatMessage[]): ChatMessage[] {
  const known = new Set(server.map((m) => m.id));
  return [...server, ...current.filter((m) => m.local && !known.has(m.id))];
}

/** "Seen" only once the other person has had this message on screen. */
export function receiptFor(m: ChatMessage, otherLastReadAt: string | null): Receipt {
  if (m.local === "sending" || m.local === "failed") return m.local;
  if (otherLastReadAt && Date.parse(otherLastReadAt) >= Date.parse(m.created_at)) return "seen";
  return "sent";
}

/** After a reload, a send that never finished is offered for retry. Retrying reuses the ID, so it is safe. */
export function restoreCached(messages: ChatMessage[]): ChatMessage[] {
  return messages.map((m) => (m.local === "sending" ? { ...m, local: "failed" as const } : m));
}

export function lastIncoming(messages: ChatMessage[]): ChatMessage | null {
  for (let i = messages.length - 1; i >= 0; i--) if (!messages[i].isOwn) return messages[i];
  return null;
}

/** "Today", "Yesterday", or the date. */
export function dayLabel(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  const start = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((start(now) - start(date)) / (24 * 60 * 60 * 1000));
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  return date.toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}

const GROUP_GAP_MS = 5 * 60 * 1000;

export type Row = { message: ChatMessage; newDay: boolean; startsGroup: boolean };

/** Marks where a new day starts, and where a run of messages from one person starts. */
export function toRows(messages: ChatMessage[]): Row[] {
  return messages.map((message, i) => {
    const prev = messages[i - 1];
    const newDay = !prev || new Date(prev.created_at).toDateString() !== new Date(message.created_at).toDateString();
    const startsGroup =
      newDay ||
      !!prev.isSystem ||
      prev.isOwn !== message.isOwn ||
      Date.parse(message.created_at) - Date.parse(prev.created_at) > GROUP_GAP_MS;
    return { message, newDay, startsGroup };
  });
}

/** Messages from the other person that arrived after the reader scrolled away from the bottom. */
export function countNewSince(messages: ChatMessage[], leftAtId: string | null): number {
  if (!leftAtId) return 0;
  const at = messages.findIndex((m) => m.id === leftAtId);
  return at < 0 ? 0 : messages.slice(at + 1).filter((m) => !m.isOwn).length;
}
