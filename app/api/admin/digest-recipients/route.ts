import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-session";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  DIGEST_RECIPIENTS_KEY,
  MAX_DIGEST_RECIPIENTS,
  getDigestRecipients,
  parseEmailList,
} from "@/lib/app-settings";

export async function GET() {
  if (!(await getAdminSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const emails = await getDigestRecipients(createAdminClient());
  return NextResponse.json({ emails });
}

export async function PUT(request: Request) {
  if (!(await getAdminSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const raw = typeof body?.emails === "string" ? body.emails : "";
  const { emails, invalid } = parseEmailList(raw);

  if (invalid.length > 0) {
    return NextResponse.json(
      { error: `Not valid email address(es): ${invalid.join(", ")}`, invalid },
      { status: 400 }
    );
  }
  if (emails.length === 0) {
    return NextResponse.json({ error: "Enter at least one email address." }, { status: 400 });
  }
  if (emails.length > MAX_DIGEST_RECIPIENTS) {
    return NextResponse.json(
      { error: `Use at most ${MAX_DIGEST_RECIPIENTS} recipients.` },
      { status: 400 }
    );
  }

  const supabase = createAdminClient();
  const { error } = await supabase.from("app_settings").upsert(
    {
      key: DIGEST_RECIPIENTS_KEY,
      value: emails.join(", "),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "key" }
  );
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ emails });
}
