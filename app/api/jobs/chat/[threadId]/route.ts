import { realLinkedInUrl } from "@/lib/profile-links";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { isUuid } from "@/lib/chat/ids";
import { threadTopic } from "@/lib/chat/signal";
import type { ChatReferral } from "@/lib/chat/referral-stage";

/** One thread and its messages. Loading does not mark anything read: see ./read. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ threadId: string }> }
) {
  const { threadId } = await params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isUuid(threadId)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const supabase = createAdminClient();

  const [{ data: thread, error: threadError }, { data: referral }, { data: rows, error: messagesError }, { data: extra }] =
    await Promise.all([
      supabase
        .from("job_threads")
        .select("id, status, job_participants(user_id, alias, reveal_agreed, last_read_at), post:job_posts!post_id(role, company)")
        .eq("id", threadId)
        .maybeSingle(),
      supabase.from("referral_requests")
        .select("id, status, seeker_id, giver_id, company, role_title, referral_link")
        .eq("thread_id", threadId)
        .limit(1)
        .maybeSingle(),
      supabase
        .from("job_messages")
        .select("id, sender_id, body, created_at")
        .eq("thread_id", threadId)
        .order("created_at", { ascending: true }),
      // On its own, so the chat still opens if this column has not been added to the database yet.
      supabase.from("referral_requests").select("context").eq("thread_id", threadId).eq("giver_id", user.id).limit(1).maybeSingle(),
    ]);
  if (threadError) return NextResponse.json({ error: "Could not load this chat." }, { status: 500 });

  const participants = thread?.job_participants ?? [];
  const me = participants.find((p) => p.user_id === user.id);
  const other = participants.find((p) => p.user_id !== user.id);
  if (!thread || !me) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  // Never answer with an empty list on a failed read: the open chat would blank out.
  if (messagesError) return NextResponse.json({ error: "Could not load this chat." }, { status: 500 });

  // Referral chats open with both names, so the older two-step reveal does not apply to them.
  const chatReferral: ChatReferral | null = referral && {
    id: referral.id,
    status: referral.status,
    viewer: referral.giver_id === user.id ? "giver" : "seeker",
    company: referral.company,
    roleTitle: referral.role_title ?? null,
    link: referral.referral_link ?? null,
    context: extra?.context ?? null,
  };

  // Names are already shared here, so the professional can also see the links the candidate added.
  if (chatReferral?.viewer === "giver") {
    const { data: candidate } = await supabase.from("users").select("*").eq("id", referral!.seeker_id).maybeSingle();
    const linkedin = candidate ? realLinkedInUrl(candidate) : null;
    const portfolio = (candidate?.portfolio_url as string | null | undefined) ?? null;
    if (linkedin || portfolio) chatReferral.links = { linkedin, portfolio };
  }

  let otherContact: string | null = null;
  if (!chatReferral && thread.status === "revealed" && other) {
    const { data: otherUser } = await supabase
      .from("users")
      .select("linkedin_profile_url, email")
      .eq("id", other.user_id)
      .single();
    otherContact = otherUser?.linkedin_profile_url || otherUser?.email || null;
  }

  const memberIds = new Set(participants.map((p) => p.user_id));
  const post = Array.isArray(thread.post) ? thread.post[0] : thread.post;

  return NextResponse.json(
    {
      status: thread.status,
      referral: chatReferral,
      role: post?.role ?? "",
      company: post?.company ?? "",
      messages: (rows ?? []).map((m) => ({
        id: m.id,
        body: m.body,
        created_at: m.created_at,
        isOwn: m.sender_id === user.id,
        isSystem: !memberIds.has(m.sender_id),
      })),
      otherAlias: other?.alias ?? "",
      otherLastReadAt: other?.last_read_at ?? null,
      myRevealAgreed: !!me.reveal_agreed,
      otherContact,
      topic: threadTopic(threadId),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
