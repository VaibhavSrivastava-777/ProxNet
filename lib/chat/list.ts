import { createAdminClient } from "@/lib/supabase/admin";
import { REFERRAL_MESSAGE_PREFIX } from "./referral-stage";

export type ChatSummary = {
  threadId: string;
  name: string;
  company: string;
  roleTitle: string | null;
  status: string;
  preview: string;
  at: string;
  unread: number;
};

const MAX_CHATS = 200;
const MAX_UNREAD_SCANNED = 500;

type Supabase = ReturnType<typeof createAdminClient>;
type Member = { thread_id: string; user_id: string; alias: string; last_read_at: string | null };

async function loadThreads(supabase: Supabase, userId: string) {
  const { data: referrals, error } = await supabase
    .from("referral_requests")
    .select("thread_id, company, role_title, status, created_at")
    .or(`seeker_id.eq.${userId},giver_id.eq.${userId}`)
    .not("thread_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(MAX_CHATS);
  if (error) throw error;
  const ids = (referrals ?? []).map((r) => r.thread_id as string);
  if (ids.length === 0) return { referrals: [], members: [] as Member[], unread: new Map<string, number>() };

  const { data: members, error: memberError } = await supabase
    .from("job_participants")
    .select("thread_id, user_id, alias, last_read_at")
    .in("thread_id", ids);
  if (memberError) throw memberError;

  const readAt = new Map<string, number>();
  for (const m of (members ?? []) as Member[]) {
    if (m.user_id === userId) readAt.set(m.thread_id, m.last_read_at ? Date.parse(m.last_read_at) : 0);
  }
  // Nothing older than the least recently read chat can be unread.
  const oldest = readAt.size ? Math.min(...readAt.values()) : 0;
  const { data: recent, error: recentError } = await supabase
    .from("job_messages")
    .select("thread_id, created_at")
    .in("thread_id", ids)
    .neq("sender_id", userId)
    .gte("created_at", new Date(oldest).toISOString())
    .order("created_at", { ascending: false })
    .limit(MAX_UNREAD_SCANNED);
  if (recentError) throw recentError;

  const unread = new Map<string, number>();
  for (const m of recent ?? []) {
    const read = readAt.get(m.thread_id);
    if (read !== undefined && Date.parse(m.created_at) > read) unread.set(m.thread_id, (unread.get(m.thread_id) ?? 0) + 1);
  }
  return { referrals: referrals ?? [], members: (members ?? []) as Member[], unread };
}

/** Unread messages across the user's referral chats, for the navigation badge. */
export async function getUnreadTotal(userId: string): Promise<number> {
  const { unread } = await loadThreads(createAdminClient(), userId);
  return [...unread.values()].reduce((a, b) => a + b, 0);
}

/** The user's referral chats, latest activity first. */
export async function getChatList(userId: string): Promise<ChatSummary[]> {
  const supabase = createAdminClient();
  const { referrals, members, unread } = await loadThreads(supabase, userId);
  if (referrals.length === 0) return [];

  const { data: threads, error } = await supabase
    .from("job_threads")
    .select("id, created_at, job_messages(body, sender_id, created_at)")
    .in("id", referrals.map((r) => r.thread_id as string))
    .order("created_at", { referencedTable: "job_messages", ascending: false })
    .limit(1, { referencedTable: "job_messages" });
  if (error) throw error;
  const byId = new Map((threads ?? []).map((t) => [t.id as string, t]));

  return referrals
    .flatMap((r) => {
      const thread = byId.get(r.thread_id as string);
      const mine = members.some((m) => m.thread_id === r.thread_id && m.user_id === userId);
      if (!thread || !mine) return [];
      const last = thread.job_messages[0];
      const body = last?.body.startsWith(REFERRAL_MESSAGE_PREFIX) ? "Referral link posted" : last?.body ?? "No messages yet";
      return [
        {
          threadId: thread.id as string,
          name: members.find((m) => m.thread_id === r.thread_id && m.user_id !== userId)?.alias || "Referral partner",
          company: r.company as string,
          roleTitle: (r.role_title as string | null) ?? null,
          status: r.status as string,
          preview: `${last?.sender_id === userId ? "You: " : ""}${body}`.slice(0, 140),
          at: (last?.created_at ?? thread.created_at) as string,
          unread: unread.get(thread.id as string) ?? 0,
        },
      ];
    })
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
