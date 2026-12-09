import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { confirmWorkEmailCode } from "@/lib/work-email";

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const result = await confirmWorkEmailCode(user.id, body?.code, "former");
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ ok: true, domain: result.domain, company: result.company });
}
