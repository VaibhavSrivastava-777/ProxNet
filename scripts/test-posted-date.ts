import { parsePostedDate, isUndatedPosting } from "../lib/jobs/posted-date";
const now = Date.parse("2026-12-19T00:00:00Z");
const days = (iso: string | null) => (iso ? Math.round((now - Date.parse(iso)) / 864e5) : null);
const cases: [string, number | null][] = [
  ["Posted 3 days ago", 3], ["30+ days ago", 31], ["2 weeks ago", 14], ["1 month ago", 30],
  ["yesterday", 1], ["Posted today", 0], ["2026-12-01", 18], ["", null], ["Apply now", null],
];
let bad = 0;
for (const [t, want] of cases) {
  const got = days(parsePostedDate(t, now));
  if (got !== want) { bad++; console.log("FAIL", t, got, want); }
}
const iso = new Date(now).toISOString();
if (!isUndatedPosting(iso, now) || !isUndatedPosting(null, now) || isUndatedPosting("2026-12-01T00:00:00Z", now)) { bad++; console.log("FAIL undated"); }
console.log(bad ? `${bad} failed` : "all passed");
process.exit(bad ? 1 : 0);
