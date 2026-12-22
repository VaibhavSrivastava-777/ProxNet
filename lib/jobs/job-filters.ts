/**
 * Centralized Job Filtering & Deduplication Utility
 * 
 * Enforces:
 * 1. India Location Filtering (positive Indian hubs, negative foreign disqualifiers)
 * 2. 30-Day Freshness Filter (jobs must not be older than 30 days)
 * 3. Junior Role Filtering (< 3 years experience / intern / fresher exclusion)
 * 4. URL Normalization & Duplicate Detection (prevent duplicate scraping & OpenAI token waste)
 */

import { isLikelyJobPostingUrl } from "./job-quality";

export const INDIAN_TECH_HUBS = [
  "bangalore", "bengaluru", "mumbai", "pune", "delhi", "new delhi", "ncr",
  "gurugram", "gurgaon", "noida", "greater noida", "hyderabad", "chennai",
  "kolkata", "kochi", "cochin", "trivandrum", "thiruvananthapuram", "coimbatore",
  "chandigarh", "ahmedabad", "indore", "jaipur", "mysore", "mysuru", "mohali",
  "lucknow", "nagpur", "bhubaneswar", "visakhapatnam", "vizag", "vadodara",
  "surat", "gandhinagar", "bhopal", "patna", "ludhiana", "thane", "navi mumbai"
];

export const INDIAN_STATES = [
  "karnataka", "maharashtra", "tamil nadu", "telangana", "andhra pradesh",
  "gujarat", "haryana", "uttar pradesh", "west bengal", "kerala", "punjab",
  "rajasthan", "madhya pradesh", "odisha", "orissa", "assam", "bihar",
  "jharkhand", "chhattisgarh", "goa", "uttarakhand", "himachal pradesh"
];

export const FOREIGN_DISQUALIFIERS = [
  "united states", "usa", "u.s.", "u.s.a.", "san francisco", "seattle", "new york",
  "austin", "chicago", "boston", "los angeles", "california", "texas",
  "united kingdom", "uk", "london", "emea", "latam", "apac", "canada",
  "toronto", "vancouver", "europe", "germany", "berlin", "munich",
  "france", "paris", "australia", "sydney", "melbourne", "singapore",
  "netherlands", "amsterdam", "ireland", "dublin", "israel", "tel aviv",
  "brazil", "mexico", "philippines", "poland", "spain", "madrid", "barcelona",
  "sweden", "stockholm", "switzerland", "zurich", "geneva", "japan", "tokyo",
  "atlanta", "tampa", "charlotte", "raleigh", "dallas", "houston",
  "sunnyvale", "santa clara", "mountain view", "palo alto", "redmond", "bellevue",
  "minneapolis", "denver", "boulder", "philadelphia", "pittsburgh", "detroit",
  "cleveland", "columbus", "jersey city", "louisville", "florida", "georgia",
  "north carolina", "south carolina", "virginia", "ohio", "illinois",
  "pennsylvania", "michigan", "colorado", "washington", "arizona",
  "massachusetts", "new jersey", "connecticut"
];

/**
 * Checks if a job title/subject contains foreign country or regional disqualifiers.
 * Detects patterns like "USA-FL", "Account Executive - US", "Senior Manager (London)", etc.
 */
export function hasForeignTitleIndicators(title?: string | null): boolean {
  if (!title) return false;
  const t = title.trim();
  const tLower = t.toLowerCase();

  // 1. SuccessFactors / ATS country codes: USA-FL, USA-CA, AUS-VIC, GBR-37, CAN-ON, etc.
  if (/\b(USA-[A-Z]{2}|AUS-[A-Z]{2,3}|GBR-[A-Z0-9]+|CAN-[A-Z]{2}|DEU-[A-Z0-9]+|FRA-[A-Z0-9]+|MEX-[A-Z0-9]+)\b/i.test(t)) {
    return true;
  }

  // 2. Explicit USA or United States
  if (/\b(usa|united states|u\.s\.a\.)\b/i.test(t)) {
    const mentionsIndia = INDIAN_TECH_HUBS.some(city => tLower.includes(city)) || /\bindia\b/i.test(tLower);
    if (!mentionsIndia) return true;
  }

  // 3. Explicit US with boundaries or suffixes (e.g. " - US", " (US)", " [US]", " / US", ", US", " – US", " — US", " US Remote")
  const usBoundaryRegex = /(?:[\-\–\—\/\|,\[\(]\s*)(?:US|U\.S\.)(?:\s*[\-\–\—\/\|,\]\)]|\s*(?:remote|only|east|west|central|north|south|region|territory|market)\b|$)/i;
  const usEndRegex = /(?:^|\s)(?:US|U\.S\.)\s*$/i;
  const usPrefixRegex = /^(?:US|U\.S\.)\s*[\-\–\—\/\|,:]/i;
  if (usBoundaryRegex.test(t) || usEndRegex.test(t) || usPrefixRegex.test(t)) {
    const mentionsIndia = INDIAN_TECH_HUBS.some(city => tLower.includes(city)) || /\bindia\b/i.test(tLower);
    if (!mentionsIndia) return true;
  }

  // 4. Foreign regions (EMEA, LATAM, North America, UK, Europe, etc.)
  const regionRegex = /(?:[\-\–\—\/\|,\[\(]\s*)(?:EMEA|LATAM|North America|United Kingdom|UK|Canada|Australia|Germany|France|Singapore|Europe)\b/i;
  if (regionRegex.test(t)) {
    const mentionsIndia = INDIAN_TECH_HUBS.some(city => tLower.includes(city)) || /\bindia\b/i.test(tLower);
    if (!mentionsIndia) return true;
  }

  // 5. Foreign tech cities in title
  const hasForeignCity = FOREIGN_DISQUALIFIERS.some(foreign => {
    if (foreign.length <= 4) return false;
    const regex = new RegExp(`(?:^|[\\s\\(\\[\\-\\–\\—\\/\\|,])\\b${foreign}\\b(?:[\\s\\)\\]\\-\\–\\—\\/\\|,]|$|\\d)`, "i");
    return regex.test(tLower);
  });
  if (hasForeignCity) {
    const mentionsIndia = INDIAN_TECH_HUBS.some(city => tLower.includes(city)) || /\bindia\b/i.test(tLower);
    if (!mentionsIndia) return true;
  }

  return false;
}

/**
 * Checks if a job location represents an Indian position or an acceptable India-friendly remote position.
 * Disqualifies foreign locations, US-only remote jobs, foreign titles, and omitted locations with no India context.
 */
export function isIndiaLocation(
  location?: string | null,
  description?: string | null,
  title?: string | null
): boolean {
  // 1. If title explicitly indicates foreign location, reject immediately
  if (title && hasForeignTitleIndicators(title)) {
    return false;
  }

  const loc = (location || "").toLowerCase().trim();
  const desc = (description || "").toLowerCase();

  // 2. Check if location has an Indian city or state FIRST
  const isIndianCity = INDIAN_TECH_HUBS.some(city => loc.includes(city));
  const isIndianState = INDIAN_STATES.some(state => loc.includes(state));
  const hasIndiaExplicit =
    loc.includes("india") ||
    loc === "in" ||
    loc === "ind" ||
    loc.includes("pan india") ||
    /\b(IND-\d+|IN,\s*\d+)\b/i.test(title || "") ||
    /\bindia\b/i.test(title || "");

  // If it's an Indian city or state or explicitly India, check if it's tainted by an explicit foreign marker (e.g. "USA-", "United States", "US")
  if (isIndianCity || isIndianState || hasIndiaExplicit) {
    const hasExplicitForeign =
      /\bUSA-[A-Z]{2}\b/i.test(loc) ||
      /\b(AUS-[A-Z]{2,3}|GBR-[A-Z0-9]+|CAN-[A-Z]{2}|DEU-[A-Z0-9]+|FRA-[A-Z0-9]+|MEX-[A-Z0-9]+)\b/i.test(loc) ||
      /\b(usa|united states|u\.s\.a\.)\b/i.test(loc) ||
      /(?:[\-\–\—\/\|,\[\(]\s*)(?:US|U\.S\.)(?:\s*[\-\–\—\/\|,\]\)]|\s*(?:only|east|west)\b|$)/i.test(loc);

    // If it has Indian hub and no explicit foreign marker, it is a valid India job!
    if (!hasExplicitForeign) {
      return true;
    }
    // If it has explicit foreign marker (e.g. Bangalore, USA), reject
    return false;
  }

  // 3. Check for foreign indicators in location
  const hasUsaStateTag = /\bUSA-[A-Z]{2}\b/i.test(loc);
  const hasOtherCountryTag = /\b(AUS-[A-Z]{2,3}|GBR-[A-Z0-9]+|CAN-[A-Z]{2}|DEU-[A-Z0-9]+|FRA-[A-Z0-9]+|MEX-[A-Z0-9]+)\b/i.test(loc);
  const hasUsPostalCode = /,\s*(?:al|ak|az|ar|ca|co|ct|de|fl|ga|hi|id|il|in|ia|ks|ky|la|me|md|ma|mi|mn|ms|mo|mt|ne|nv|nh|nj|nm|ny|nc|nd|oh|ok|or|pa|ri|sc|sd|tn|tx|ut|vt|va|wa|wv|wi|wy)\b/i.test(loc);

  const isForeignLoc = hasUsaStateTag || hasOtherCountryTag || hasUsPostalCode || FOREIGN_DISQUALIFIERS.some(foreign => {
    if (foreign.length <= 4) {
      const escaped = foreign.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const regex = new RegExp(`(^|[^a-z])${escaped}([^a-z]|$)`, "i");
      return regex.test(loc);
    }
    return loc.includes(foreign);
  });

  if (isForeignLoc) {
    return false;
  }

  // 4. Handle remote designations
  const isRemote = loc.includes("remote") || loc.includes("anywhere") || loc.includes("work from home") || loc.includes("wfh");
  if (isRemote) {
    // Check description for US-only / foreign-only restrictions
    if (desc) {
      const usOnlyPhrases = [
        "must be located in the us",
        "must be located in the united states",
        "us citizenship",
        "us work authorization",
        "authorized to work in the us without",
        "us only",
        "north america only",
        "eligible to work in the united states",
        "within the united states",
        "resident of the united states",
      ];
      if (usOnlyPhrases.some(phrase => desc.includes(phrase))) {
        return false;
      }
    }

    return true;
  }

  // 5. If location was blank or unspecified, check description
  if (!loc) {
    if (!desc) return false;
    const hasIndiaCityInDesc = INDIAN_TECH_HUBS.some(city => desc.includes(city));
    const hasIndiaWordInDesc = /\bindia\b/i.test(desc);
    return hasIndiaCityInDesc || hasIndiaWordInDesc;
  }

  return false;
}

/**
 * Checks if a job posting is at most maxDays old (default: 30 days).
 * If posted_at is null or unparseable, returns true (defaults to fresh).
 */
/** Postings older than this are never kept or shown. */
export const JOB_MAX_AGE_DAYS = 30;

/** ISO timestamp of the oldest posting date that is still shown. */
export function jobCutoffIso(): string {
  return new Date(Date.now() - JOB_MAX_AGE_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

/** True only for a real, parseable posting date. Missing or invalid dates are not a date. */
export function hasPostingDate(postedAt?: string | null): boolean {
  if (!postedAt || !postedAt.trim()) return false;
  return !isNaN(new Date(postedAt).getTime());
}

export function isJobFresh(postedAt?: string | null, maxDays: number = 30): boolean {
  if (!postedAt || !postedAt.trim()) {
    return true; // No date provided, assume current
  }

  const jobDate = new Date(postedAt);
  if (isNaN(jobDate.getTime())) {
    return true; // Unparseable, accept
  }

  const now = Date.now();
  const jobTime = jobDate.getTime();
  const ageMs = now - jobTime;
  const maxAgeMs = maxDays * 24 * 60 * 60 * 1000;

  // Allow up to 1 day into future for timezone discrepancies
  if (jobTime > now + 24 * 60 * 60 * 1000) {
    return true;
  }

  return ageMs <= maxAgeMs;
}

/**
 * Checks if a job is a junior, intern, or fresher role (< 3 years experience).
 * Senior feed excludes these roles.
 */
export function isJuniorJob(title: string, description?: string | null): boolean {
  const t = title.toLowerCase();
  const d = (description || "").toLowerCase();

  const seniorKeywords = [
    "senior", "sr.", "sr ", "lead", "principal", "staff", "director",
    "manager", "architect", "head", "vp", "chief", "fellow", "founding"
  ];
  if (seniorKeywords.some(kw => t.includes(kw))) {
    return false;
  }

  const juniorTitles = [
    "junior", "jr.", "jr ", "intern", "internship", "trainee", "fresher",
    "entry-level", "entry level", "graduate trainee", "apprentice"
  ];
  if (juniorTitles.some(kw => t.includes(kw))) {
    return true;
  }

  const expRegexes = [
    /(\d+)\s*(?:-|to)\s*(\d+)\s*years?/gi,
    /(\d+)\+?\s*years?\s+(?:of\s+)?experience/gi,
    /experience\s+(?:of\s+)?(\d+)\+?\s*years?/gi,
    /min(?:imum)?\s*(\d+)\s*years?/gi,
  ];

  for (const regex of expRegexes) {
    let match;
    regex.lastIndex = 0;
    while ((match = regex.exec(d)) !== null) {
      const val1 = parseInt(match[1], 10);
      const val2 = match[2] ? parseInt(match[2], 10) : null;
      if (!isNaN(val1)) {
        if (val2 !== null) {
          if (val2 < 3) return true;
        } else {
          if (val1 < 3) return true;
        }
      }
    }
  }

  return false;
}

/**
 * Normalizes a job URL by removing tracking query parameters, hash fragments,
 * and trailing slashes for reliable deduplication.
 */
export function normalizeJobUrl(rawUrl: string): string {
  if (!rawUrl) return "";
  try {
    const url = new URL(rawUrl.trim());
    // Strip common tracking and session parameters
    const paramsToRemove = [
      "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content",
      "gh_jid", "gh_src", "ref", "source", "lever-source", "mode", "iis", "iisn",
      "fbclid", "gclid", "s", "trk"
    ];
    for (const p of paramsToRemove) {
      url.searchParams.delete(p);
    }
    url.hash = ""; // Strip fragment
    let clean = url.toString();
    if (clean.endsWith("/") && clean.length > url.origin.length + 1) {
      clean = clean.slice(0, -1);
    }
    return clean.toLowerCase();
  } catch {
    // Fallback: basic string cleanup
    return rawUrl.split("?")[0].split("#")[0].replace(/\/+$/, "").toLowerCase().trim();
  }
}

const TITLE_DICTIONARY_WORDS = new Set([
  "senior", "sr", "junior", "jr", "lead", "principal", "staff", "associate", "director", "manager", "head", "vp",
  "vice", "president", "consultant", "advisory", "architect", "engineer", "engineering", "developer", "specialist",
  "analyst", "administrator", "admin", "executive", "representative", "officer", "coordinator", "intern", "trainee",
  "founder", "general", "chief", "deputy", "assistant", "product", "program", "project", "technical", "technology",
  "data", "software", "hardware", "cloud", "security", "devops", "platform", "infrastructure", "systems", "network",
  "qa", "quality", "test", "testing", "automation", "frontend", "front", "end", "backend", "back", "fullstack",
  "full", "stack", "mobile", "ios", "android", "ai", "ml", "machine", "learning", "deep", "nlp", "llm", "genai",
  "computer", "vision", "research", "scientist", "science", "analytics", "business", "operations", "ops", "sales",
  "marketing", "growth", "customer", "success", "support", "service", "services", "experience", "gtm", "commercial",
  "enterprise", "strategic", "strategy", "account", "partner", "partnerships", "finance", "financial", "accounting",
  "talent", "people", "hr", "human", "resources", "recruiter", "recruiting", "legal", "compliance", "procurement",
  "supply", "chain", "logistics", "warehouse", "brand", "creative", "design", "designer", "content", "writer",
  "communications", "relations", "pr", "merchandiser", "merchandising", "vendor", "retail", "solutions", "office",
  "ceo", "cto", "cfo", "coo", "cpo", "with", "and", "of", "for", "in", "at", "to", "the", "ii", "iii", "iv", "v",
  "1", "2", "3", "4", "5", "6", "contract", "contractor", "months", "month", "management", "digital", "global",
  "regional", "local", "core", "group", "team", "billing", "payments", "revenue", "inbound", "outbound", "field",
  "inside", "retention", "engagement", "lifecycle", "media", "social", "seo", "sem", "crm", "erp", "saas", "b2b",
  "b2c", "fintech", "edtech", "healthtech", "web", "app", "database", "dba", "site", "reliability", "sre", "secops",
  "infosec", "cyber", "systrack", "ahmedabad", "bangalore", "bengaluru", "hyderabad", "delhi", "mumbai", "pune",
  "spanish", "german", "french", "italian", "japanese", "mandarin", "chinese", "apac", "emea", "latam", "americas"
]);

/**
 * Splits concatenated unspaced titles like "enterprisecustomersuccessmanager" into clean English words.
 */
export function splitUnspacedTitle(str: string): string {
  if (!str) return str;
  const s = str.toLowerCase().trim();
  const n = s.length;

  const dp: Array<string[] | null> = new Array(n + 1).fill(null);
  dp[0] = [];

  for (let i = 0; i < n; i++) {
    if (dp[i] === null) continue;

    for (let j = i + 1; j <= n; j++) {
      const word = s.substring(i, j);
      if (TITLE_DICTIONARY_WORDS.has(word)) {
        if (dp[j] === null || dp[j]!.length > dp[i]!.length + 1) {
          dp[j] = [...dp[i]!, word];
        }
      }
    }
  }

  if (dp[n] !== null) {
    return dp[n]!
      .map(w => {
        if (["ai", "ml", "hr", "pr", "qa", "vp", "ceo", "cto", "cfo", "coo", "cpo", "gtm", "ii", "iii", "iv", "sre", "dba", "erp", "crm", "seo", "sem", "apac", "emea", "latam"].includes(w)) {
          return w.toUpperCase();
        }
        if (["of", "and", "in", "at", "to", "for", "with", "the"].includes(w)) {
          return w.toLowerCase();
        }
        return w.charAt(0).toUpperCase() + w.slice(1);
      })
      .join(" ");
  }

  return str.charAt(0).toUpperCase() + str.slice(1);
}

/**
 * Normalizes a job title for display with proper spacing and title casing,
 * while automatically repairing unspaced titles.
 */
export function cleanJobTitle(title: string): string {
  if (!title) return "Job Opening";

  // 1. Separate camelCase / PascalCase transitions (e.g. "CustomerSuccess" -> "Customer Success")
  let cleaned = title
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_\t\n\r]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  // 2. If title was stripped of spaces (like 'enterprisecustomersuccessmanager'), segment words
  if (cleaned.length > 10 && !cleaned.includes(" ")) {
    cleaned = splitUnspacedTitle(cleaned);
  }

  // 3. If all lowercase or all uppercase (and > 4 chars), title-case appropriately
  const isAllLower = cleaned === cleaned.toLowerCase();
  const isAllUpper = cleaned === cleaned.toUpperCase() && cleaned.length > 4;
  if ((isAllLower || isAllUpper) && cleaned.includes(" ")) {
    cleaned = cleaned
      .split(" ")
      .map(w => {
        const lower = w.toLowerCase();
        if (["ai", "ml", "hr", "pr", "qa", "vp", "ceo", "cto", "cfo", "coo", "cpo", "gtm", "ii", "iii", "iv", "sre", "dba", "erp", "crm", "seo", "sem", "apac", "emea", "latam"].includes(lower)) {
          return lower.toUpperCase();
        }
        if (["of", "and", "in", "at", "to", "for", "with", "the"].includes(lower)) {
          return lower;
        }
        return lower.charAt(0).toUpperCase() + lower.slice(1);
      })
      .join(" ");
  }

  return cleaned.trim();
}

/**
 * Normalizes a job title for display with proper word spacing.
 */
export function normalizeJobTitle(title: string): string {
  return cleanJobTitle(title);
}

/**
 * Generates an alphanumeric fingerprint solely for duplicate detection.
 */
export function getJobTitleFingerprint(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]/g, "").trim();
}

/**
 * Evaluates whether a scraped job meets all eligibility criteria for ProxNet:
 * 1. Valid title and description length
 * 2. Posted within the last 30 days
 * 3. Located in India or valid India-friendly remote
 * 4. Not a junior / intern role (< 3 years exp)
 */
export function isJobEligible(job: {
  title: string;
  location?: string | null;
  description?: string | null;
  posted_at?: string | null;
  url?: string | null;
}): { eligible: boolean; reason?: string } {
  if (!job.title || job.title.trim().length < 3 || job.title === "Unknown Title") {
    return { eligible: false, reason: "Invalid or empty job title" };
  }

  // URL Quality Filter: reject non-posting pages (search, landing, category, PDF)
  if (job.url && !isLikelyJobPostingUrl(job.url)) {
    return { eligible: false, reason: "URL is not a specific job posting requisition" };
  }

  // A posting needs a stated posting date. Scrapers leave it empty when the source shows none.
  if (!hasPostingDate(job.posted_at)) {
    return { eligible: false, reason: "No posting date shown" };
  }

  // 30-Day Freshness Filter
  if (!isJobFresh(job.posted_at, JOB_MAX_AGE_DAYS)) {
    return { eligible: false, reason: `Posted more than 30 days ago (${job.posted_at})` };
  }

  // India Location Filter (incorporating title & subject indicators)
  if (!isIndiaLocation(job.location, job.description, job.title)) {
    return { eligible: false, reason: `Location '${job.location || "unspecified"}' / Title '${job.title}' does not match India criteria` };
  }

  // Junior Role Filter
  if (isJuniorJob(job.title, job.description)) {
    return { eligible: false, reason: "Junior or intern role (< 3 years exp)" };
  }

  return { eligible: true };
}

/**
 * Determines whether two company names represent the same organization.
 * Used to ensure candidates are NEVER shown their own current company as a matched opportunity.
 * Handles variations in corporate suffixes, regional subsidiaries, and abbreviations.
 */
export function isSameCompany(compA?: string | null, compB?: string | null): boolean {
  if (!compA || !compB) return false;
  const a = compA.trim().toLowerCase();
  const b = compB.trim().toLowerCase();
  if (!a || !b) return false;
  if (a === b) return true;

  const stripSuffixes = (str: string) => {
    return str
      .replace(/[.,/#!$%^&*;:{}=\-_`~()]/g, " ")
      .replace(/\b(inc|incorporated|llc|ltd|limited|corp|corporation|technologies|technology|solutions|services|group|holdings|pvt|private|india|global|international|co|company|systems|software|labs|enterprise|enterprises)\b/gi, "")
      .replace(/\s+/g, " ")
      .trim();
  };

  const cleanA = stripSuffixes(a);
  const cleanB = stripSuffixes(b);

  const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  if (cleanA && cleanB) {
    if (cleanA === cleanB) return true;

    // Check multi-word phrase containment with strict word boundaries
    // e.g. "bureau veritas" inside "bureau veritas via wrocus"
    const hasWordBoundaryPhrase = (haystack: string, needle: string) => {
      if (needle.length < 3) return false;
      const regex = new RegExp(`(^|\\s)${escapeRegex(needle)}(\\s|$)`, "i");
      return regex.test(haystack);
    };

    if (hasWordBoundaryPhrase(cleanA, cleanB) || hasWordBoundaryPhrase(cleanB, cleanA)) {
      return true;
    }
  }

  // Common aliases & abbreviations
  const aliases: Array<[string, string]> = [
    ["hp", "hewlett packard"],
    ["ibm", "international business machines"],
    ["aws", "amazon"],
    ["jpmorgan", "jp morgan"],
    ["chase", "jpmorgan"],
    ["lseg", "london stock exchange"],
    ["pwc", "pricewaterhousecoopers"],
    ["ey", "ernst young"],
    ["ey", "ernst & young"],
    ["dell", "dell technologies"],
    ["msft", "microsoft"],
    ["fb", "meta"],
    ["goog", "google"],
    ["hcl", "hcltech"],
    ["hcl", "hcl technologies"],
    ["hcltech", "hcl technologies"],
    ["tcs", "tata consultancy services"],
  ];

  const hasWord = (haystack: string, word: string) => {
    if (!word || word.length < 2) return false;
    const regex = new RegExp(`(^|\\s)${escapeRegex(word)}(\\s|$)`, "i");
    return regex.test(haystack);
  };

  for (const [alias1, alias2] of aliases) {
    const cleanAlias1 = stripSuffixes(alias1);
    const cleanAlias2 = stripSuffixes(alias2);

    const matchA1 = cleanA === cleanAlias1 || hasWord(cleanA, cleanAlias1);
    const matchA2 = cleanA === cleanAlias2 || hasWord(cleanA, cleanAlias2);
    const matchB1 = cleanB === cleanAlias1 || hasWord(cleanB, cleanAlias1);
    const matchB2 = cleanB === cleanAlias2 || hasWord(cleanB, cleanAlias2);

    if ((matchA1 && matchB2) || (matchA2 && matchB1)) return true;
  }

  return false;
}

