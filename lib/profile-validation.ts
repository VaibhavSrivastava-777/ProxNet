import { isWorkEmailFresh } from "@/lib/work-email-freshness";
/**
 * Helper to validate user profile completeness and onboarding requirements.
 */

export interface OnboardingRequirements {
  hasName: boolean;
  hasEmail: boolean;
  hasDesignation: boolean;
  hasCompany: boolean;
  hasHomeLocation: boolean;
}

/**
 * Returns breakdown of minimum onboarding requirements:
 * 1. Name (full_name)
 * 2. Email (email)
 * 3. Designation (job_title)
 * 4. Company Name (company)
 * 5. Home Location (home_lat + home_lng or home_name)
 */
export function checkOnboardingRequirements(user: any): OnboardingRequirements {
  if (!user) {
    return {
      hasName: false,
      hasEmail: false,
      hasDesignation: false,
      hasCompany: false,
      hasHomeLocation: false,
    };
  }

  const hasName = !!user.full_name?.trim();
  const hasEmail = !!user.email?.trim();
  const hasDesignation = !!user.job_title?.trim();
  const hasCompany = !!user.company?.trim();
  const hasHomeLocation =
    (user.home_lat != null &&
      user.home_lng != null &&
      !isNaN(Number(user.home_lat)) &&
      !isNaN(Number(user.home_lng))) ||
    !!user.home_name?.trim();

  return {
    hasName,
    hasEmail,
    hasDesignation,
    hasCompany,
    hasHomeLocation,
  };
}

/**
 * Onboarding validation:
 * Keeps minimum bar of name, email, designation, company name and Home location.
 * If any of these 5 fields is missing, user is redirected to profile onboarding.
 */
export function isOnboardingIncomplete(user: any): boolean {
  if (!user) return true;
  const reqs = checkOnboardingRequirements(user);
  // Home location is optional (defaulted at signup). Work-email verification is not
  // an onboarding requirement: unverified professionals can still request referrals.
  return !(reqs.hasName && reqs.hasEmail && reqs.hasDesignation);
}

/**
 * Backward-compatible profile incomplete check.
 */
export function isProfileIncomplete(user: any): boolean {
  return isOnboardingIncomplete(user);
}

/**
 * Checks whether user has completed minimum profile onboarding requirements.
 */
export function isProfileComplete(user: any): boolean {
  return !isProfileIncomplete(user);
}

/**
 * Prioritizes a list of users for batch operations (e.g. Resend email jobs, crons):
 * 1. Users with completed profiles appear first.
 * 2. Within each group, users with higher profile completeness scores appear first.
 */
export function prioritizeUsersByProfileCompleteness<T extends Record<string, any>>(users: T[]): T[] {
  if (!Array.isArray(users) || users.length <= 1) return users || [];
  return [...users].sort((a, b) => {
    const completeA = isProfileComplete(a) ? 1 : 0;
    const completeB = isProfileComplete(b) ? 1 : 0;
    if (completeA !== completeB) {
      return completeB - completeA; // Complete profiles first
    }
    const scoreA = calculateProfileCompleteness(a);
    const scoreB = calculateProfileCompleteness(b);
    return scoreB - scoreA; // Higher completeness score first
  });
}

export interface CompletenessItem {
  key: string;
  label: string;
  weight: number;
  completed: boolean;
  sectionId?: string;
}

/**
 * Detailed weighted breakdown of 10 profile areas (10% each = 100% total)
 */
export function getProfileCompletenessItems(user: any): CompletenessItem[] {
  if (!user) return [];

  const reqs = checkOnboardingRequirements(user);
  const hasPhoto = !!user.profile_photo_url?.trim();

  // Four items, 25% each. The company comes from work-email verification.
  return [
    { key: "full_name", label: "Full Name", weight: 25, completed: reqs.hasName, sectionId: "section-personal" },
    { key: "job_title", label: "Designation / Role", weight: 25, completed: reqs.hasDesignation, sectionId: "section-personal" },
    { key: "photo", label: "Profile Photo", weight: 25, completed: hasPhoto, sectionId: "section-personal" },
    {
      key: "work_email",
      label: "Verified work email and company",
      weight: 25,
      completed: isWorkEmailFresh(user.work_email_verified_at) && reqs.hasCompany,
      sectionId: "section-personal",
    },
  ];
}

/**
 * Calculates profile completeness as an integer percentage from 0 to 100.
 */
export function calculateProfileCompleteness(user: any): number {
  if (!user) return 0;
  const items = getProfileCompletenessItems(user);
  const totalCompleted = items.reduce((acc, item) => (item.completed ? acc + item.weight : acc), 0);
  return Math.min(100, Math.max(0, Math.round(totalCompleted)));
}

/**
 * Returns labels of missing fields for helpful prompts.
 */
export function getMissingProfileFields(user: any): string[] {
  const items = getProfileCompletenessItems(user);
  return items.filter((item) => !item.completed).map((item) => item.label);
}
