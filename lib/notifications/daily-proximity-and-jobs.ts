import { createAdminClient } from "@/lib/supabase/admin";
import { buildProfileEmbeddingText } from "@/lib/profile-embedding-text";
import { sendNotification } from "@/lib/notifications";
import { haversineDistanceMeters } from "@/lib/geo/haversine";
import { isSameCompany, isIndiaLocation } from "@/lib/jobs/job-filters";
import { prioritizeUsersByProfileCompleteness } from "@/lib/profile-validation";

export interface DailyDigestResult {
  userId: string;
  neighborNotificationSent: boolean;
  jobNotificationSent: boolean;
  newNeighborCount?: number;
  topJobs?: Array<{ id: string; title: string; company: string; score: number }>;
}

/**
 * Evaluates and dispatches daily proximity alerts (new members in 2km)
 * and top 3 matching job opportunities for members who provided a resume.
 */
export async function sendDailyUserDigest(userId: string): Promise<DailyDigestResult> {
  const supabase = createAdminClient();

  // 1. Fetch user's profile and preferences
  const { data: user, error: userError } = await supabase
    .from("users")
    .select("id, full_name, email, company, job_title, about, resume_text, profile_digest, embedding, home_lat, home_lng")
    .eq("id", userId)
    .single();

  if (userError || !user) {
    return { userId, neighborNotificationSent: false, jobNotificationSent: false };
  }

  let neighborNotificationSent = false;
  let jobNotificationSent = false;
  let newNeighborCount = 0;
  const topJobs: Array<{ id: string; title: string; company: string; score: number }> = [];

  const now = new Date();
  const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  // -------------------------------------------------------------
  // PART 1: Check for addition of any new member in 2km proximity
  // -------------------------------------------------------------
  if (user.home_lat && user.home_lng) {
    const userLat = Number(user.home_lat);
    const userLng = Number(user.home_lng);

    // Fetch members who joined in the last 24 hours with home coordinates
    const { data: newMembers } = await supabase
      .from("users")
      .select("id, full_name, anonymous_name, job_title, company, home_lat, home_lng, created_at")
      .neq("id", user.id)
      .eq("is_blocked", false)
      .gte("created_at", twentyFourHoursAgo)
      .not("home_lat", "is", null)
      .not("home_lng", "is", null);

    const neighborsWithin2Km: Array<{
      id: string;
      name: string;
      title: string;
      company: string;
      distanceMeters: number;
    }> = [];

    for (const m of newMembers || []) {
      if (m.home_lat && m.home_lng) {
        const dist = haversineDistanceMeters(userLat, userLng, Number(m.home_lat), Number(m.home_lng));
        if (dist <= 2000) { // 2km
          neighborsWithin2Km.push({
            id: m.id,
            name: m.full_name || m.anonymous_name || "A professional",
            title: m.job_title || "Colleague",
            company: m.company || "tech community",
            distanceMeters: dist,
          });
        }
      }
    }

    if (neighborsWithin2Km.length > 0) {
      newNeighborCount = neighborsWithin2Km.length;
      // Sort closest first
      neighborsWithin2Km.sort((a, b) => a.distanceMeters - b.distanceMeters);
      const closest = neighborsWithin2Km[0];
      const distKm = (closest.distanceMeters / 1000).toFixed(1);

      const title = `👋 New Neighbor Nearby (${distKm} km)`;
      const body = neighborsWithin2Km.length === 1
        ? `${closest.name} (${closest.title} @ ${closest.company}) joined ProxNet within ${distKm} km of your neighborhood.`
        : `${closest.name} and ${neighborsWithin2Km.length - 1} other professional${neighborsWithin2Km.length > 2 ? "s" : ""} joined ProxNet within 2 km of you.`;

      await sendNotification(user.id, {
        title,
        body,
        url: "/network",
        data: {
          type: "new_neighbor_2km",
          count: newNeighborCount,
          closestDistanceKm: distKm,
        },
      });
      neighborNotificationSent = true;
    }
  }

  // -------------------------------------------------------------
  // PART 2: Daily Notification of Top 3 Matching Opportunities
  // Evaluates top 3 jobs and clubs profile completion reminder when profile is incomplete
  // -------------------------------------------------------------
  const missingProfileFields: string[] = [];
  const hasResume = Boolean(user.resume_text && user.resume_text.trim().length >= 20);
  if (!hasResume) missingProfileFields.push("resume");
  if (!user.job_title?.trim()) missingProfileFields.push("current designation");
  if (!user.company?.trim()) missingProfileFields.push("company");
  if (!user.home_lat) missingProfileFields.push("location");
  const isProfileIncomplete = missingProfileFields.length > 0;

  try {
    // 1. Check if user already received top 3 opportunities notification in the last 20 hours
    const twentyHoursAgo = new Date(Date.now() - 20 * 60 * 60 * 1000).toISOString();
    const { data: recentJobNotifs } = await supabase
      .from("in_app_notifications")
      .select("id")
      .eq("user_id", user.id)
      .gte("created_at", twentyHoursAgo)
      .or("title.ilike.%Top 3%,body.ilike.%Top 3%")
      .limit(1);

    if (!recentJobNotifs || recentJobNotifs.length === 0) {
      let userEmbedding = user.embedding;

      // Generate embedding if missing and resume exists
      if (!userEmbedding && process.env.OPENAI_API_KEY && hasResume) {
        try {
          const textToEmbed = buildProfileEmbeddingText(user.job_title, `Resume: ${user.resume_text}`);
          const embRes = await fetch("https://api.openai.com/v1/embeddings", {
            method: "POST",
            headers: {
              "Authorization": `Bearer ${process.env.OPENAI_API_KEY}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              input: textToEmbed,
              model: "text-embedding-3-small",
            }),
          });
          if (embRes.ok) {
            const embData = await embRes.json();
            userEmbedding = embData.data?.[0]?.embedding;
            if (userEmbedding) {
              await supabase.from("users").update({ embedding: userEmbedding }).eq("id", user.id);
            }
          }
        } catch (e: any) {
          console.warn(`[daily-digest] Failed embedding generation for ${user.id}:`, e.message);
        }
      }

      let candidateMatches: any[] = [];

      // Match against active scraped jobs
      if (userEmbedding) {
        const { data: vectorMatches, error: matchError } = await supabase.rpc("match_scraped_jobs", {
          query_embedding: userEmbedding,
          match_threshold: 0.15,
          match_count: 60,
        });

        if (!matchError && vectorMatches) {
          candidateMatches = vectorMatches;
        }
      }

      // If vector matching returned few or user has no embedding, supplement with fresh jobs
      if (candidateMatches.length < 5) {
        const thirtyDaysAgoIso = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
        const { data: freshJobs } = await supabase
          .from("scraped_jobs")
          .select("id, title, company, location, url, posted_at, similarity")
          .gte("posted_at", thirtyDaysAgoIso)
          .order("posted_at", { ascending: false })
          .limit(30);

        if (freshJobs) {
          candidateMatches = [...candidateMatches, ...freshJobs];
        }
      }

      // Exclude current company and pick top 3 from distinct companies
      const userCompany = user.company?.trim() || "";
      const seenCompanies = new Set<string>();

      for (const j of candidateMatches) {
        if (!j.company) continue;
        if (!isIndiaLocation(j.location, j.description, j.title)) continue;
        if (userCompany && isSameCompany(j.company, userCompany)) continue;
        // Strictly ensure distinct companies across top 3 (including aliases & subsidiaries)
        const isDuplicateCompany = topJobs.some((tj) => isSameCompany(tj.company, j.company));
        if (!isDuplicateCompany) {
          const sim = Number(j.similarity) || 0.6;
          const score = Math.min(98, Math.max(76, Math.round(52 + sim * 50)));

          topJobs.push({
            id: j.id,
            title: j.title || "Job Opportunity",
            company: j.company.trim(),
            score,
          });
        }
        if (topJobs.length >= 3) break;
      }

      if (topJobs.length > 0) {
        const summaryList = topJobs.map((j, idx) => `${idx + 1}. ${j.title} @ ${j.company} (${j.score}%)`).join(" | ");
        const title = `🎯 Top 3 Job Opportunities Today`;
        let body = hasResume
          ? `Matched to your resume: ${summaryList}. Tap to prepare & apply!`
          : `Top tech openings today: ${summaryList}. Tap to prepare & apply!`;

        if (isProfileIncomplete) {
          const missingText = missingProfileFields.join(" & ");
          body += ` 💡 Tip: Add your ${missingText} in your profile to unlock tailored 90%+ match accuracy and inside referrals!`;
        }

        const targetUrl = isProfileIncomplete
          ? `/jobs?highlight=${encodeURIComponent(topJobs[0].id)}&wizard=profile`
          : `/jobs?highlight=${encodeURIComponent(topJobs[0].id)}`;

        await sendNotification(user.id, {
          title,
          body,
          url: targetUrl,
          data: {
            type: "daily_top_3_jobs",
            jobIds: topJobs.map((j) => j.id),
            scores: topJobs.map((j) => j.score),
            incompleteProfile: isProfileIncomplete,
            missingProfileFields,
            forceEmail: true,
          },
        });
        jobNotificationSent = true;
      }
    }
  } catch (err) {
    console.error(`Failed to dispatch top 3 jobs notification for user ${user.id}:`, err);
  }

  return {
    userId,
    neighborNotificationSent,
    jobNotificationSent,
    newNeighborCount,
    topJobs,
  };
}

/**
 * Runs the daily proximity & top 3 matching jobs digest across all active users.
 */
export async function runDailyProximityAndJobsCron(): Promise<{
  totalUsersChecked: number;
  neighborsAlertedCount: number;
  jobsAlertedCount: number;
}> {
  const supabase = createAdminClient();

  const { data: users, error } = await supabase
    .from("users")
    .select("id, full_name, email, company, job_title, home_lat, home_lng, home_name, resume_text, profile_digest")
    .eq("is_blocked", false)
    .eq("is_active", true);

  if (error || !users) {
    console.error("Failed to fetch users for daily proximity and jobs cron:", error);
    return { totalUsersChecked: 0, neighborsAlertedCount: 0, jobsAlertedCount: 0 };
  }

  // Prioritize dispatching Resend emails and digests to users who have completed their profiles
  const prioritizedUsers = prioritizeUsersByProfileCompleteness(users);

  let neighborsAlertedCount = 0;
  let jobsAlertedCount = 0;

  for (const u of prioritizedUsers) {
    try {
      const res = await sendDailyUserDigest(u.id);
      if (res.neighborNotificationSent) neighborsAlertedCount++;
      if (res.jobNotificationSent) jobsAlertedCount++;
      // Brief breathing room between user notifications
      await new Promise((resolve) => setTimeout(resolve, 80));
    } catch (e) {
      console.error(`Error processing digest for user ${u.id}:`, e);
    }
  }

  return {
    totalUsersChecked: users.length,
    neighborsAlertedCount,
    jobsAlertedCount,
  };
}
