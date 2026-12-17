import assert from "assert";
import { blendFit, seniorityLevel } from "../lib/fit/score";
import { atThreshold, auc, histogram } from "../lib/fit-metrics";

/** Rule checks for the blended referral fit and the evaluation maths. Run: npx tsx scripts/test-fit-blend.ts */
assert.equal(seniorityLevel("Associate Product Manager"), 1);
assert.equal(seniorityLevel("Associate Director, Finance"), 5);
assert.equal(seniorityLevel("Senior Software Engineer"), 3);
assert.equal(seniorityLevel("Engineering Manager"), 4);
assert.equal(seniorityLevel("Senior Manager, Sales"), 5);
assert.equal(seniorityLevel("VP Engineering"), 6);
assert.equal(seniorityLevel("Software Engineer"), null);

const pm = { title: "Senior Product Manager", tags: ["Product Roadmap", "Agile"], summary: "Product manager for B2B SaaS: roadmaps and discovery." };

// A role in the same function with matching skills goes up; a big seniority gap goes down.
const onTarget = blendFit(80, pm, { title: "Senior Product Manager", description: "Own the product roadmap, run discovery, write PRDs and user stories with agile teams." });
assert(onTarget.fit > 80, `on-target should rise, got ${onTarget.fit}`);
const farUp = blendFit(80, pm, { title: "Director of Product", description: "Lead product strategy." });
assert(farUp.fit < 80, `a 2-level gap should lower the score, got ${farUp.fit}`);

// Different function is capped, however similar the text looked.
const wrong = blendFit(
  85,
  { title: "Financial Analyst", summary: "FP&A, budgeting and forecasting, financial modeling." },
  { title: "Senior Software Engineer", description: "Build microservices in Java and AWS with Docker and Kubernetes." }
);
assert(wrong.fit <= 30, `incompatible function must be capped, got ${wrong.fit}`);

// The blend never leaves 0-99.
for (const s of [0, 40, 99]) {
  const r = blendFit(s, pm, { title: "Chief Executive Officer", description: "" });
  assert(r.fit >= 0 && r.fit <= 99);
}

// Evaluation maths.
const rows = [
  { fit: 90, positive: true },
  { fit: 80, positive: true },
  { fit: 70, positive: false },
  { fit: 60, positive: true },
  { fit: 40, positive: false },
  { fit: 40, positive: false },
];
assert(Math.abs((auc(rows) as number) - 8 / 9) < 1e-9);
assert.equal(auc([{ fit: 1, positive: true }]), null);
assert.equal(histogram([5, 15, 99]).reduce((n, b) => n + b.count, 0), 3);
assert.deepEqual(atThreshold(rows, 60), { cutoff: 60, kept: 4, precision: 0.75, recall: 1 });

console.log("fit blend tests passed");
