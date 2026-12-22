import { after, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { notify } from "@/lib/referrals";
import { signalThread } from "@/lib/chat/signal";
import { REFERRAL_MESSAGE_PREFIX } from "@/lib/chat/referral-stage";

/** Giver posts the referral link (or code) in the chat. Starts the seeker's confirmation step. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;

  const { link } = await request.json().catch(() => ({}));
  const cleanLink = typeof link === "string" ? link.trim() : "";
  // Must be a secure link to a referral page, or a referral code (letters, digits, - and _).
  const isSecureLink = (() => {
    try {
      return new URL(cleanLink).protocol === "https:" && cleanLink.length <= 500;
    } catch {
      return false;
    }
  })();
  const isCode = /^[A-Za-z0-9_-]{6,40}$/.test(cleanLink);
  if (!isSecureLink && !isCode) {
    return NextResponse.json(
      { error: "Paste a https:// referral link or the referral code (6–40 letters, digits, - or _)." },
      { status: 400 }
    );
  }

  const supabase = createAdminClient();
  const { data: req } = await supabase
    .from("referral_requests")
    .select("id, seeker_id, giver_id, thread_id, status")
    .eq("id", id)
    .maybeSingle();
  if (!req || req.giver_id !== user.id) {
    return NextResponse.json({ error: "Request not found" }, { status: 404 });
  }
  if (req.status !== "accepted" || !req.thread_id) {
    return NextResponse.json({ error: "Accept the request before posting a referral" }, { status: 409 });
  }

  const now = new Date().toISOString();
  // Conditional: a withdrawal made in the meantime wins, and the link is never posted twice.
  const { data: claimed, error: updErr } = await supabase
    .from("referral_requests")
    .update({ status: "referral_posted", referral_link: cleanLink, posted_at: now })
    .eq("id", req.id)
    .eq("status", "accepted")
    .select("id")
    .maybeSingle();
  if (updErr) return NextResponse.json({ error: updErr.message }, { status: 500 });
  if (!claimed) return NextResponse.json({ error: "This referral has already moved on." }, { status: 409 });

  await supabase.from("job_messages").insert({
    thread_id: req.thread_id,
    sender_id: user.id,
    body: REFERRAL_MESSAGE_PREFIX + cleanLink,
  });
  after(() => signalThread(req.thread_id));

  await notify(
    req.seeker_id,
    "Referral posted",
    "Your referral is ready. Open the chat and confirm once you've received it.",
    `/jobs/chat/${req.thread_id}`
  );

  return NextResponse.json({ ok: true });
}
