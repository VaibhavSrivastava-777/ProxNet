import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { markWorkEmailLeft } from "@/lib/work-email";

export async function POST() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const result = await markWorkEmailLeft(user.id);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ ok: true });
}
