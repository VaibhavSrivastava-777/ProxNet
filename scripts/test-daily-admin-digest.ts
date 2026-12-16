import * as dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
dotenv.config({ path: ".env" });

import assert from "assert";
import { createAdminClient } from "../lib/supabase/admin";
import { getPreviousDayIstBounds, generateDailyAdminDigestData } from "../lib/admin-digest";
import { buildDailyDigestEmailHtml } from "../lib/email/daily-digest-email";

async function run() {
  console.log("================================================================================");
  console.log("🧪 TEST SUITE: DAILY 8 AM ADMINISTRATIVE DIGEST EMAIL & METRICS ENGINE");
  console.log("================================================================================\n");

  // 1. Test IST Date Bounds Calculation
  console.log("[Test 1] Testing IST previous day bounds calculation...");
  const bounds = getPreviousDayIstBounds();
  console.log("   IST Bounds:", bounds);
  const diffMs = new Date(bounds.endUtcIso).getTime() - new Date(bounds.startUtcIso).getTime();
  console.log(`   Time window span: ${diffMs / (1000 * 60 * 60)} hours (${diffMs} ms)`);
  assert(Math.abs(diffMs - 86399999) < 2000, "Window must be exactly 24 hours");
  assert(bounds.dateStr.length > 5, "Date string must be formatted");

  // 2. Test Digest Data Aggregation
  console.log("\n[Test 2] Testing generateDailyAdminDigestData aggregation...");
  const supabase = createAdminClient();
  const report = await generateDailyAdminDigestData(supabase);

  console.log("   --- Referral funnel (yesterday) ---");
  console.log(`   • Requests: ${report.funnel.requestsSent}, offers: ${report.funnel.offersSent}`);
  console.log(`   • Accepted: ${report.funnel.accepted}, posted: ${report.funnel.referralsPosted}, completed: ${report.funnel.completed}`);
  console.log("   --- Needs action ---");
  console.log(`   • Stuck referrals: ${report.stuck.total}`);
  console.log("   --- Supply and demand ---");
  console.log(`   • Verified givers: ${report.supply.verifiedGivers} across ${report.supply.companiesCovered} companies`);
  console.log(`   • Coverage gaps: ${report.coverageGaps.length}`);

  assert(typeof report.funnel.completed === "number", "Funnel counts must be numbers");
  assert(Array.isArray(report.stuck.items), "stuck.items must be an array");
  assert(Array.isArray(report.coverageGaps), "coverageGaps must be an array");

  // 3. Test HTML Email Generation
  console.log("\n[Test 3] Testing buildDailyDigestEmailHtml email layout...");
  const { subject, html } = buildDailyDigestEmailHtml(report);
  console.log(`   Subject: "${subject}"`);
  console.log(`   HTML Length: ${html.length} characters`);

  assert(subject.includes("ProxNet Daily Pulse"), "Subject must contain 'ProxNet Daily Pulse'");
  assert(html.includes("Needs action"), "HTML must contain the Needs action section");
  assert(html.includes("Demand without supply"), "HTML must contain the coverage gaps section");
  assert(html.includes("https://www.proxnet.in/admin"), "HTML must include CTA to admin dashboard");

  // 4. Test Resend API Dispatch to ProxNet.Connect@Gmail.com
  const apiKey = process.env.RESEND_API_KEY;
  const fromEmail = process.env.RESEND_FROM_EMAIL || "notifications@proxnet.in";
  const toEmail = "ProxNet.Connect@Gmail.com";

  console.log(`\n[Test 4] Dispatching test email via Resend API to ${toEmail}...`);
  assert(apiKey, "RESEND_API_KEY is required");

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: `ProxNet <${fromEmail}>`,
      to: toEmail,
      subject,
      html,
    }),
  });

  const resendResult = await res.json();
  if (!res.ok) {
    console.error("❌ Resend API failed:", resendResult);
    throw new Error(`Resend returned HTTP ${res.status}: ${JSON.stringify(resendResult)}`);
  }

  console.log(`✅ Email delivered successfully to ${toEmail}! Message ID: ${resendResult.id}`);

  console.log("\n================================================================================");
  console.log("🎉 ALL DAILY ADMINISTRATIVE DIGEST & EMAIL DISPATCH TESTS PASSED!");
  console.log("================================================================================\n");
}

run().catch((err) => {
  console.error("❌ Test failed:", err);
  process.exit(1);
});
