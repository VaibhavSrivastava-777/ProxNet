import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { setVerifiedCompany } from "@/lib/work-email";

/** Names the company for a verified professional on a new domain. Allowed once. */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const result = await setVerifiedCompany(user.id, body?.company);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ ok: true, company: result.company, domain: result.domain });
}
