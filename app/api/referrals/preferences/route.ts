import { connection, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";

const EMPLOYMENT = ["employed", "between_jobs"] as const;
const NOTICE = ["immediate", "15", "30", "60", "90"] as const;
const ACTIVELY_LOOKING_DAYS = 30;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function cleanText(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim().replace(/\s+/g, " ");
  return t ? t.slice(0, max) : null;
}

function cleanDate(v: unknown): string | null | "invalid" {
  if (v === null || v === "" || v === undefined) return null;
  if (typeof v !== "string" || !DATE_RE.test(v)) return "invalid";
  const d = new Date(`${v}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.getTime() > Date.now() + 24 * 60 * 60 * 1000) return "invalid";
  return v;
}

const SELECT =
  "employment_status, last_employer, last_employer_ended_on, current_role_started_on, target_roles, notice_period, actively_looking_until, former_employee_verified_at, show_name_to_verified";

/** Optional seeker and professional details: employment status, target roles, notice period, actively looking. */
export async function GET() {
  await connection();
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { data } = await createAdminClient().from("users").select(SELECT).eq("id", user.id).single();
  return NextResponse.json({ preferences: data ?? null });
}

export async function POST(request: Request) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const update: Record<string, unknown> = {};

  if ("employmentStatus" in body) {
    if (body.employmentStatus !== null && !EMPLOYMENT.includes(body.employmentStatus)) {
      return NextResponse.json({ error: "Choose employed or between jobs." }, { status: 400 });
    }
    update.employment_status = body.employmentStatus ?? null;
  }
  if ("lastEmployer" in body) update.last_employer = cleanText(body.lastEmployer, 80);
  if ("lastEmployerEndedOn" in body) {
    const d = cleanDate(body.lastEmployerEndedOn);
    if (d === "invalid") return NextResponse.json({ error: "Enter a valid end date." }, { status: 400 });
    update.last_employer_ended_on = d;
  }
  if ("currentRoleStartedOn" in body) {
    const d = cleanDate(body.currentRoleStartedOn);
    if (d === "invalid") return NextResponse.json({ error: "Enter a valid start date." }, { status: 400 });
    update.current_role_started_on = d;
  }
  if ("targetRoles" in body) {
    const roles = Array.isArray(body.targetRoles)
      ? body.targetRoles.map((r: unknown) => cleanText(r, 60)).filter((r: string | null): r is string => !!r)
      : [];
    update.target_roles = Array.from(new Set(roles)).slice(0, 3);
  }
  if ("noticePeriod" in body) {
    if (body.noticePeriod !== null && !NOTICE.includes(body.noticePeriod)) {
      return NextResponse.json({ error: "Choose a notice period." }, { status: 400 });
    }
    update.notice_period = body.noticePeriod ?? null;
  }
  if ("showNameToVerified" in body) update.show_name_to_verified = body.showNameToVerified === true;
  if ("activelyLooking" in body) {
    // Opt-in and off by default. It lapses after 30 days so stale tags don't mislead givers.
    update.actively_looking_until = body.activelyLooking
      ? new Date(Date.now() + ACTIVELY_LOOKING_DAYS * 24 * 60 * 60 * 1000).toISOString()
      : null;
  }

  if (Object.keys(update).length === 0) return NextResponse.json({ error: "Nothing to save." }, { status: 400 });

  const supabase = createAdminClient();
  const { error } = await supabase.from("users").update(update).eq("id", user.id);
  if (error) return NextResponse.json({ error: "Could not save your details. Try again." }, { status: 500 });

  const { data } = await supabase.from("users").select(SELECT).eq("id", user.id).single();
  return NextResponse.json({ preferences: data });
}
