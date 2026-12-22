import { jobCutoffIso } from "@/lib/jobs/job-filters";
import { connection } from "next/server";
import { buildProfileEmbeddingText } from "@/lib/profile-embedding-text";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { cleanJobTitle, isSameCompany } from "@/lib/jobs/job-filters";
import { detectCandidateDiscipline, detectFunctionalDiscipline, areDisciplinesCompatible } from "@/lib/jobs/discipline";
import { isLikelyJobPostingUrl } from "@/lib/jobs/job-quality";
import { computeSkillAlignment } from "@/lib/jobs/skill-matching";

function isJuniorJob(title: string, description: string): boolean {
  const t = title.toLowerCase();
  const d = description.toLowerCase();

  const seniorKeywords = ["senior", "sr.", "sr ", "lead", "principal", "staff", "director", "manager", "architect", "head", "vp", "chief"];
  const isExplicitlySenior = seniorKeywords.some(kw => t.includes(kw));
  if (isExplicitlySenior) {
    return false;
  }

  const juniorTitles = ["junior", "jr.", "jr ", "intern", "trainee", "fresher", "entry-level", "entry level"];
  if (juniorTitles.some(kw => t.includes(kw))) {
    return true;
  }

  const expRegexes = [
    /(\d+)\s*(?:-|to)\s*(\d+)\s*years?/gi,
    /(\d+)\+?\s*years?\s+(?:of\s+)?experience/gi,
    /experience\s+(?:of\s+)?(\d+)\+?\s*years?/gi,
    /min(?:imum)?\s*(\d+)\s*years?/gi
  ];

  for (const regex of expRegexes) {
    let match;
    regex.lastIndex = 0;
    while ((match = regex.exec(d)) !== null) {
      const val1 = parseInt(match[1], 10);
      const val2 = match[2] ? parseInt(match[2], 10) : null;
      if (!isNaN(val1)) {
        if (val2 !== null) {
          if (val2 < 3) {
            return true;
          }
        } else {
          if (val1 < 3) {
            return true;
          }
        }
      }
    }
  }

  return false;
}

export async function GET() {
  await connection();
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const supabase = createAdminClient();

    const { data: userProfile, error: profileError } = await supabase
      .from("users")
      .select("job_title, company, about, resume_text, resume_url, wallet, embedding, profile_digest, invite_code")
      .eq("id", user.id)
      .single();

    if (profileError || !userProfile) {
      return NextResponse.json({ error: "Failed to fetch user profile" }, { status: 500 });
    }

    let profileDigest = userProfile.profile_digest;
    const OPENAI_KEY = process.env.OPENAI_API_KEY;

    // 1. Generate profile_digest if missing
    if (!profileDigest && OPENAI_KEY) {
      try {
        console.log(`Generating profile digest for user ${user.id}...`);
        const denseContext = userProfile.resume_text ? `Resume: ${userProfile.resume_text}` : `About: ${userProfile.about || "None"}`;
        const prompt = `Create a short JSON profile digest for a professional candidate based on their details:
Job Title: ${userProfile.job_title || "Unknown"}
Company: ${userProfile.company || "Unknown"}
Details: ${denseContext.substring(0, 4000)}

Return ONLY a JSON object with:
{
  "skills": ["skill1", "skill2"],
  "summary": "1-sentence professional summary",
  "experienceYears": 5
}`;

        const oaiRes = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${OPENAI_KEY}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            model: "gpt-4o-mini",
            messages: [{ role: "user", content: prompt }],
            response_format: { type: "json_object" }
          })
        });

        if (oaiRes.ok) {
          const oaiData = await oaiRes.json();
          const existingDigest = userProfile.profile_digest || {};
          const parsedSkills = JSON.parse(oaiData.choices[0].message.content);
          profileDigest = {
            ...existingDigest,
            ...parsedSkills,
          };
          
          // Save merged profile_digest to DB
          await supabase
            .from("users")
            .update({ profile_digest: profileDigest })
            .eq("id", user.id);
          console.log("Profile digest saved successfully.");
        }
      } catch (digestErr: unknown) {
        const msg = digestErr instanceof Error ? digestErr.message : String(digestErr);
        console.error("Error generating profile digest:", msg);
      }
    }

    let userEmbedding = userProfile.embedding;

    // 2. Generate embedding on-the-fly if not saved yet
    if (!userEmbedding && OPENAI_KEY) {
      const denseContext = userProfile.resume_text ? `Resume: ${userProfile.resume_text}` : `About: ${userProfile.about || "None"}`;
      const textToEmbed = buildProfileEmbeddingText(userProfile.job_title, denseContext);

      const oaiRes = await fetch("https://api.openai.com/v1/embeddings", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${OPENAI_KEY}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          input: textToEmbed,
          model: "text-embedding-3-small"
        })
      });

      if (oaiRes.ok) {
        const oaiData = await oaiRes.json();
        userEmbedding = oaiData.data[0].embedding;
        
        await supabase
          .from("users")
          .update({ embedding: userEmbedding })
          .eq("id", user.id);
      }
    }

    // 3. Stage 1: Fast vector retrieval using Supabase RPC function
    let matchedJobsList: any[] = [];
    if (userEmbedding) {
      const { data: matchedJobs, error: matchError } = await supabase.rpc("match_scraped_jobs", {
        query_embedding: userEmbedding,
        match_threshold: 0.20,
        match_count: 250
      });

      if (!matchError && matchedJobs && matchedJobs.length > 0) {
        matchedJobsList = matchedJobs;
      }
    }

    // Fallback: If no vector matches (e.g. new user or sparse profile), fetch recent verified jobs
    if (matchedJobsList.length === 0) {
      const { data: fallbackJobs } = await supabase
        .from("scraped_jobs")
        .select("id, title, company, location, url, description, posted_at, keywords")
        .gte("posted_at", jobCutoffIso())
        .order("posted_at", { ascending: false })
        .limit(100);
      matchedJobsList = (fallbackJobs || []).map((j, i) => ({
        ...j,
        similarity: Math.max(0.40, 0.58 - (i * 0.002))
      }));
    }

    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    interface ScrapedJobRow {
      id: string;
      title: string;
      company: string;
      location?: string | null;
      description?: string | null;
      keywords?: string[] | null;
      posted_at?: string | null;
      url?: string | null;
      similarity?: number | null;
      contact_id?: string | null;
      contact_alias?: string | null;
    }

    const userCompany = userProfile.company?.trim() || "";

    const candidateProfile = {
      id: user.id,
      job_title: userProfile.job_title,
      company: userProfile.company,
      about: userProfile.about,
      resume_text: userProfile.resume_text,
      profile_digest: profileDigest,
    };
    const candDiscipline = detectCandidateDiscipline(candidateProfile);

    // Pre-filter candidate jobs by freshness (30-day window), seniority, valid job posting URL,
    // EXCLUDE candidate's own company, and ensure functional discipline compatibility
    const candidateJobs: ScrapedJobRow[] = [];
    for (const row of (matchedJobsList as ScrapedJobRow[] | null) || []) {
      if (isSameCompany(row.company, userCompany)) continue;
      if (row.url && !isLikelyJobPostingUrl(row.url)) continue;
      if (row.posted_at) {
        const jobDate = new Date(row.posted_at);
        if (!isNaN(jobDate.getTime()) && jobDate < thirtyDaysAgo) continue;
      }
      if (isJuniorJob(row.title, row.description || "")) continue;
      const jobDiscipline = detectFunctionalDiscipline(row.title, row.description);
      if (!areDisciplinesCompatible(candDiscipline, jobDiscipline)) continue;
      candidateJobs.push(row);
    }

    // Pick up to 3 best-matching jobs per company to guarantee rich cross-company diversity in reranking
    const companyJobCounts = new Map<string, number>();
    const diverseCandidateJobs: ScrapedJobRow[] = [];
    for (const job of candidateJobs) {
      const cKey = (job.company || "").toLowerCase().trim();
      const count = companyJobCounts.get(cKey) || 0;
      if (count < 3) {
        diverseCandidateJobs.push(job);
        companyJobCounts.set(cKey, count + 1);
      }
      if (diverseCandidateJobs.length >= 45) break;
    }

    const jobsToRerank = diverseCandidateJobs.map(j => ({
      id: j.id,
      title: j.title,
      company: j.company,
      location: j.location,
      description: j.description,
      keywords: j.keywords || [],
      posted_at: j.posted_at,
      url: j.url,
      rawSimilarity: j.similarity ?? undefined,
    }));

    const { rerankJobsForCandidate } = await import("@/lib/jobs/reranker");
    const rerankedMap = await rerankJobsForCandidate(candidateProfile, jobsToRerank);

    // Group jobs by company and filter out Low Match (< 50%)
    const companyGroups: Record<string, {
      company: string;
      contactsCount: number;
      referralContacts: Array<{ id: string; alias: string; is_followed?: boolean }>;
      jobs: Array<{
        id: string;
        title: string;
        location: string;
        url: string;
        description: string;
        posted_at: string;
        keywords: string[];
        matchRate: number;
        score: number;
        label: string;
        reason: string;
        matchedSkills?: string[];
        missingSkills?: string[];
        skillCoveragePercent?: number;
      }>;
    }> = {};

    for (const row of candidateJobs) {
      const reranked = rerankedMap.get(row.id);
      const score = reranked ? reranked.score : Math.min(45, Math.round((row.similarity || 0.35) * 100));
      const label = reranked ? reranked.label : "Low Match";
      const reason = reranked ? reranked.reason : "Profile evaluation completed.";
      const skillsAlignment = reranked?.skillsAlignment || computeSkillAlignment(candidateProfile, row);

      // Only display jobs with at least Moderate Match (>= 50%) to eliminate cross-functional noise
      if (score < 50) continue;

      const companyKey = row.company.trim();
      if (!companyGroups[companyKey]) {
        companyGroups[companyKey] = {
          company: row.company,
          contactsCount: 0,
          referralContacts: [],
          jobs: []
        };
      }

      const group = companyGroups[companyKey];

      // Add unique referral contacts (avoiding self)
      if (row.contact_id && row.contact_id !== user.id) {
        if (!group.referralContacts.find(c => c.id === row.contact_id)) {
          group.referralContacts.push({
            id: row.contact_id,
            alias: row.contact_alias || "Anonymous Professional"
          });
        }
      }

      // Add job listing if not already present
      if (!group.jobs.find(j => j.id === row.id)) {
        group.jobs.push({
          id: row.id,
          title: cleanJobTitle(row.title),
          location: row.location || "Remote",
          url: row.url || "",
          description: row.description || "",
          posted_at: row.posted_at || "",
          keywords: row.keywords || [],
          matchRate: score,
          score,
          label,
          reason,
          matchedSkills: skillsAlignment.matchedSkills,
          missingSkills: skillsAlignment.missingSkills,
          skillCoveragePercent: skillsAlignment.coveragePercent,
        });
      }
    }

    // Fallback pass: If user has fewer than 6 companies, populate with the best diverse candidate openings
    // that are discipline-compatible and carry a genuine match score
    if (Object.keys(companyGroups).length < 6) {
      for (const row of diverseCandidateJobs) {
        const companyKey = (row.company || "Hiring Company").trim();
        if (companyGroups[companyKey]) continue; // already added

        const jobDiscipline = detectFunctionalDiscipline(row.title, row.description);
        if (!areDisciplinesCompatible(candDiscipline, jobDiscipline)) continue;
        if (row.url && !isLikelyJobPostingUrl(row.url)) continue;

        const reranked = rerankedMap.get(row.id);
        const score = reranked ? reranked.score : Math.round((row.similarity || 0.45) * 100);
        if (score < 45) continue;
        const label = reranked ? reranked.label : "Active Role";
        const reason = reranked ? reranked.reason : "Verified active opening from company career board.";
        const skillsAlignment = reranked?.skillsAlignment || computeSkillAlignment(candidateProfile, row);

        companyGroups[companyKey] = {
          company: row.company,
          contactsCount: 0,
          referralContacts: [],
          jobs: [{
            id: row.id,
            title: cleanJobTitle(row.title),
            location: row.location || "Remote",
            url: row.url || "",
            description: row.description || "",
            posted_at: row.posted_at || "",
            keywords: row.keywords || [],
            matchRate: score,
            score,
            label,
            reason,
            matchedSkills: skillsAlignment.matchedSkills,
            missingSkills: skillsAlignment.missingSkills,
            skillCoveragePercent: skillsAlignment.coveragePercent,
          }]
        };

        if (row.contact_id && row.contact_id !== user.id) {
          companyGroups[companyKey].referralContacts.push({
            id: row.contact_id,
            alias: row.contact_alias || "Anonymous Professional"
          });
        }

        if (Object.keys(companyGroups).length >= 15) break;
      }
    }

    // 5. Merge on-demand evaluated matches (from profile_digest.evaluated_matches)
    const evaluatedMatches = (profileDigest as any)?.evaluated_matches || {};
    const evaluatedJobIds = Object.keys(evaluatedMatches).filter(id => {
      const m = evaluatedMatches[id];
      return m && typeof m.score === "number" && m.score >= 50;
    });

    if (evaluatedJobIds.length > 0) {
      const existingJobIds = new Set<string>();
      for (const group of Object.values(companyGroups)) {
        for (const j of group.jobs) {
          existingJobIds.add(j.id);
          // If already present, ensure latest evaluated score & reason take precedence
          if (evaluatedMatches[j.id]) {
            const ev = evaluatedMatches[j.id];
            j.score = ev.score;
            j.matchRate = ev.score;
            j.label = ev.label;
            j.reason = ev.reason;
          }
        }
      }

      const missingJobIds = evaluatedJobIds.filter(id => !existingJobIds.has(id));
      if (missingJobIds.length > 0) {
        const { data: missingJobs } = await supabase
          .from("scraped_jobs")
          .select("id, title, company, location, url, description, posted_at, keywords")
          .in("id", missingJobIds);

        for (const job of missingJobs || []) {
          if (job.url && !isLikelyJobPostingUrl(job.url)) continue;
          const jobDiscipline = detectFunctionalDiscipline(job.title, job.description);
          if (!areDisciplinesCompatible(candDiscipline, jobDiscipline)) continue;

          const compKey = (job.company || "Hiring Company").trim();
          if (!companyGroups[compKey]) {
            companyGroups[compKey] = {
              company: job.company || "Hiring Company",
              contactsCount: 0,
              referralContacts: [],
              jobs: [],
            };
          }
          const evalData = evaluatedMatches[job.id];
          if (!companyGroups[compKey].jobs.some(j => j.id === job.id)) {
            companyGroups[compKey].jobs.push({
              id: job.id,
              title: cleanJobTitle(job.title),
              location: job.location || "Remote",
              url: job.url || "",
              description: job.description || "",
              posted_at: job.posted_at || "",
              keywords: job.keywords || [],
              matchRate: evalData.score,
              score: evalData.score,
              label: evalData.label,
              reason: evalData.reason,
            });
          }
        }
      }
    }

    // 6. Populate real company employees into referral contacts for all companies (including user's own company)
    const { data: companyEmployees } = await supabase
      .from("users")
      .select("id, company, job_title")
      .eq("is_active", true)
      .neq("id", user.id)
      .not("company", "is", null);

    const companyEmployeesMap = new Map<string, Array<{ id: string; alias: string }>>();
    for (const u of companyEmployees || []) {
      if (u.company && u.company.trim()) {
        const cKey = u.company.trim().toLowerCase();
        if (!companyEmployeesMap.has(cKey)) {
          companyEmployeesMap.set(cKey, []);
        }
        companyEmployeesMap.get(cKey)!.push({
          id: u.id,
          alias: u.job_title ? `${u.job_title} @ ${u.company}` : `Professional @ ${u.company}`
        });
      }
    }

    // Merge company employees into referralContacts of each group
    for (const group of Object.values(companyGroups)) {
      const cKey = group.company.trim().toLowerCase();
      const employees = companyEmployeesMap.get(cKey) || [];
      for (const emp of employees) {
        if (!group.referralContacts.find(c => c.id === emp.id)) {
          group.referralContacts.push({
            id: emp.id,
            alias: emp.alias
          });
        }
      }
    }

    // Fetch user details for all referralContacts to anonymize names
    const allContactIds = Object.values(companyGroups).flatMap(g => g.referralContacts.map(c => c.id));
    if (allContactIds.length > 0) {
      const { data: contactsData } = await supabase
        .from('users')
        .select('id, job_title, company')
        .in('id', allContactIds);
      
      // Fetch followed status
      const { data: followsData } = await supabase
        .from('follows')
        .select('following_id')
        .eq('follower_id', user.id)
        .in('following_id', allContactIds);
      
      const followedSet = new Set(followsData?.map(f => f.following_id) || []);
      const contactMap = new Map(contactsData?.map(c => [c.id, c]) || []);

      for (const group of Object.values(companyGroups)) {
        for (const contact of group.referralContacts) {
          const u = contactMap.get(contact.id);
          if (u) {
            contact.alias = u.job_title ? `${u.job_title} @ ${u.company || group.company}` : `Professional @ ${u.company || group.company}`;
          }
          contact.is_followed = followedSet.has(contact.id);
        }
      }
    }

    // Include matched job groups sorted by highest reranked score (strictly excluding candidate's own company)
    const finalCompanies = Object.values(companyGroups)
      .filter(g => !isSameCompany(g.company, userCompany))
      .map(g => {
        g.contactsCount = g.referralContacts.length;
        g.jobs.sort((a, b) => {
          const scoreA = a.score ?? a.matchRate ?? 0;
          const scoreB = b.score ?? b.matchRate ?? 0;
          if (scoreB !== scoreA) return scoreB - scoreA;
          const dateA = a.posted_at ? new Date(a.posted_at).getTime() : 0;
          const dateB = b.posted_at ? new Date(b.posted_at).getTime() : 0;
          return dateB - dateA;
        });
        return g;
      });

    // Sort companies by the highest job match score overall in their list
    finalCompanies.sort((a, b) => {
      const maxA = a.jobs.length > 0 ? a.jobs[0].score : 0;
      const maxB = b.jobs.length > 0 ? b.jobs[0].score : 0;
      return maxB - maxA;
    });

    // Sanitize any corrupt or mismatched connectors in deep_career_blueprints
    if (profileDigest && Array.isArray((profileDigest as any).deep_career_blueprints)) {
      let needsDbUpdate = false;
      const cleanedBlueprints = (profileDigest as any).deep_career_blueprints.map((bp: any) => {
        if (bp.connector && bp.connector.type === "proxnet") {
          const isPramod = bp.connector.proxnetUserId === "6052f1f7-b42c-4fab-bd08-2d98b0ff5252" ||
            (bp.connector.name && bp.connector.name.toLowerCase().includes("prmod"));
          const roleComp = bp.connector.role?.split("@")[1]?.trim();
          const pathComp = bp.connector.connectionPath?.split("@")[1]?.replace(")", "").trim();
          const connComp = roleComp || pathComp || (isPramod ? "T" : "");

          const isSame = connComp && isSameCompany(connComp, bp.company) && (connComp.toLowerCase().trim() !== "t" || bp.company.toLowerCase().trim() === "t");

          if (isPramod || !isSame) {
            needsDbUpdate = true;
            return {
              ...bp,
              connector: {
                type: "linkedin",
                linkedinSearchUrl: `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(bp.company + " (Director OR Head OR VP)")}`,
                linkedinAlumniUrl: `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(bp.company)}`,
                outreachMessage: `Hi [Name], I noticed ${bp.company}'s ${bp.title}. With my background, I'd love to connect and learn about the team's roadmap.`,
                connectionPath: `LinkedIn Direct: Hiring Leader at ${bp.company}`,
              },
            };
          }
        }
        return bp;
      });

      (profileDigest as any).deep_career_blueprints = cleanedBlueprints;

      if (needsDbUpdate) {
        (async () => {
          try {
            await supabase.from("users").update({ profile_digest: profileDigest }).eq("id", user.id);
          } catch {}
        })();
      }
    }

    return NextResponse.json({
      success: true,
      isMatchingCompleted: true,
      hasResume: Boolean(userProfile?.resume_text && userProfile.resume_text.trim().length > 50),
      resumeUrl: userProfile?.resume_url || null,
      wallet: userProfile?.wallet ?? 0,
      inviteCode: userProfile?.invite_code || null,
      profileDigest,
      currentUserId: user.id,
      currentUserCompany: userProfile?.company || null,
      companies: finalCompanies
    }, {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
        "Pragma": "no-cache",
        "Expires": "0",
      },
    });

  } catch (error) {
    console.error("Suggested jobs error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
