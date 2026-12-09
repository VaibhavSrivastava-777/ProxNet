import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { requestWorkEmailCode } from "@/lib/work-email";

/** Sends a code to an old work address to verify a former employer (UX review item 20). */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const result = await requestWorkEmailCode(user.id, body?.email, "former");
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ ok: true, expiresInMinutes: result.expiresInMinutes });
}
