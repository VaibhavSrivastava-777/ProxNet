/**
 * Referral fit, in two modes (env REFERRAL_FIT_MODE):
 *   "embedding" (default): similarity between the role and the person, mapped to 0-99. Today's behaviour.
 *   "blend": the same similarity, then adjusted by three checks a similarity score cannot make:
 *     - functional discipline (a finance profile is not a fit for an engineering role),
 *     - required-skill coverage (tools and skills the posting names that the profile lacks),
 *     - seniority gap (Associate vs Director).
 * Adjustments are bounded, so the blend can reorder close scores but cannot turn a poor semantic match into a strong one.
 * Compare the two with `npm run fit:eval` before switching.
 */
import { fitForCandidate } from "@/lib/referrals-fit";
import { detectCandidateDiscipline, detectFunctionalDiscipline, relateDisciplines } from "@/lib/jobs/discipline";
import { computeSkillAlignment } from "@/lib/jobs/skill-matching";

export type FitMode = "embedding" | "blend";

export function fitMode(): FitMode {
  return process.env.REFERRAL_FIT_MODE?.trim().toLowerCase() === "blend" ? "blend" : "embedding";
}

export type FitCandidate = {
  title?: string | null;
  tags?: string[] | null;
  /** Short summary or about text. */
  summary?: string | null;
  resumeText?: string | null;
};
export type FitRole = { title: string; description?: string | null; keywords?: string[] | null };

/** Tunable in one place. Starting points, to be set from `npm run fit:eval` results. */
export const BLEND = {
  incompatibleCap: 30,
  adjacentCap: 74,
  minRequiredSkills: 3, // below this many named skills, skill coverage says too little to use
  skillNeutral: 50, // coverage at which skills neither help nor hurt
  skillWeight: 0.3,
  skillMaxBoost: 10,
  skillMaxPenalty: 15,
  levelPenalty: [0, 3, 10, 18], // by level gap: 0, 1, 2, 3 or more
} as const;

/**
 * Rough career level from a job title: 0 intern, 1 junior, 2 mid, 3 senior, 4 lead / staff / manager,
 * 5 director / head, 6 VP, 7 C-level. Null when the title gives no signal at all.
 */
export function seniorityLevel(title: string | null | undefined): number | null {
  const t = (title ?? "").toLowerCase();
  if (!t.trim()) return null;
  if (/\bintern(ship)?\b/.test(t)) return 0;
  if (/\b(chief|president|c[etfmo]o)\b/.test(t)) return 7;
  if (/\b(vp|svp|evp|vice president)\b/.test(t)) return 6;
  if (/\b(director|head of|avp|senior manager|sr\.? manager|group manager)\b/.test(t)) return 5;
  if (/\b(junior|jr\.?|entry[- ]level|graduate|trainee|fresher)\b/.test(t)) return 1;
  // "Associate Product Manager" is junior; "Associate Director" was already caught above.
  if (/\bassociate\b/.test(t)) return 1;
  if (/\b(principal|staff|lead|manager)\b/.test(t)) return 4;
  if (/\b(senior|sr\.?)\b/.test(t)) return 3;
  return null;
}

export type BlendResult = { fit: number; semantic: number; reasons: string[] };

/** Applies the discipline, skill and seniority checks to a semantic score (0-99). */
export function blendFit(semantic: number, candidate: FitCandidate, role: FitRole): BlendResult {
  const reasons: string[] = [];
  let score = semantic;

  // 1. Functional discipline: a cap, not an adjustment.
  const candDiscipline = detectCandidateDiscipline({
    job_title: candidate.title,
    resume_text: candidate.resumeText,
    about: candidate.summary,
  });
  const roleDiscipline = detectFunctionalDiscipline(role.title, role.description);
  const relation = relateDisciplines(candDiscipline, roleDiscipline);
  if (relation === "incompatible") {
    if (score > BLEND.incompatibleCap) reasons.push("Different function from this role");
    score = Math.min(score, BLEND.incompatibleCap);
  } else if (relation === "adjacent") {
    score = Math.min(score, BLEND.adjacentCap);
  }

  // 2. Required skills named in the posting that the profile covers.
  const alignment = computeSkillAlignment(
    { tags: candidate.tags, about: candidate.summary, job_title: candidate.title, resume_text: candidate.resumeText },
    { title: role.title, description: role.description, keywords: role.keywords }
  );
  if (alignment.totalRequiredSkills >= BLEND.minRequiredSkills) {
    const raw = (alignment.coveragePercent - BLEND.skillNeutral) * BLEND.skillWeight;
    const delta = Math.max(-BLEND.skillMaxPenalty, Math.min(BLEND.skillMaxBoost, raw));
    score += delta;
    if (alignment.matchedSkills.length) reasons.push(`Matches: ${alignment.matchedSkills.slice(0, 4).join(", ")}`);
    if (alignment.missingSkills.length && delta < 0) reasons.push(`Missing: ${alignment.missingSkills.slice(0, 3).join(", ")}`);
  }

  // 3. Seniority gap. A title with no level signal counts as mid when the other side has one.
  const c = seniorityLevel(candidate.title);
  const r = seniorityLevel(role.title);
  if (c !== null || r !== null) {
    const gap = Math.abs((c ?? 2) - (r ?? 2));
    const penalty = BLEND.levelPenalty[Math.min(gap, BLEND.levelPenalty.length - 1)];
    if (penalty > 0) {
      score -= penalty;
      if (gap >= 2) reasons.push("Seniority differs from the role");
    }
  }

  return { fit: Math.max(0, Math.min(99, Math.round(score))), semantic, reasons };
}

/**
 * The fit number every referral surface uses. Null when either embedding is missing.
 * In "embedding" mode this is exactly the plain similarity score.
 */
export function fitFor(params: {
  roleEmbedding: number[] | null;
  candidateEmbedding: unknown;
  candidate?: FitCandidate;
  role?: FitRole;
}): number | null {
  const semantic = fitForCandidate(params.roleEmbedding, params.candidateEmbedding);
  if (semantic === null) return null;
  if (fitMode() !== "blend" || !params.candidate || !params.role) return semantic;
  return blendFit(semantic, params.candidate, params.role).fit;
}
