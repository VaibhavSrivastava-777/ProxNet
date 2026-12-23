import { after, connection } from "next/server";
import { cleanLinkedInUrl, cleanPortfolioUrl, readPortfolioAndRefresh } from "@/lib/profile-links";
import { buildProfileEmbeddingText } from "@/lib/profile-embedding-text";
import { NextResponse } from "next/server";
import { getCurrentUser, getFreshUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { isProfileIncomplete, calculateProfileCompleteness } from "@/lib/profile-validation";
import { initiateWelcomeMessage } from "@/lib/ai-chat";
import { reverseGeocodeGoogle as reverseGeocode } from "@/lib/geocode";
import { ownSummaryProblem, refreshReferralProfile } from "@/lib/professional-summary";
import { invalidateCachedUser } from "@/lib/user-cache";

export const maxDuration = 60;

async function reverseGeocodeNominatim(lat: number, lng: number): Promise<string | null> {
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=16`, {
      headers: {
        "User-Agent": "ProxNet/1.0"
      }
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data || !data.address) return null;
    
    const addr = data.address;
    const parts = [
      addr.neighbourhood,
      addr.suburb,
      addr.road,
      addr.residential,
      addr.city_district,
      addr.city || addr.town
    ].filter(Boolean);
    
    if (parts.length > 0) {
      return parts.slice(0, 2).join(", ");
    }
    return data.display_name || null;
  } catch (e) {
    console.error("Reverse geocoding failed", e);
    return null;
  }
}

export async function GET() {
  await connection();
  const user = await getFreshUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const digest = (user as any).profile_digest || {};
  return NextResponse.json({
    ...user,
    profile_photo_url: user.profile_photo_url || (user as any).picture || (user as any).image || null,
    push_reward_claimed: Boolean(digest.push_reward_claimed || digest.rewarded_actions?.includes("push_notifications_enabled")),
    help_offers: user.help_offers || digest.help_offers || [],
    tinkering_with: user.tinkering_with || digest.tinkering_with || [],
    ask_me_about: user.ask_me_about || digest.ask_me_about || [],
    quick_chat_preference: user.quick_chat_preference || digest.quick_chat_preference || "chai",
    society_name: user.society_name || digest.society_name || null,
  });
}

export async function PATCH(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json();

  if (!isSupabaseConfigured()) {
    const mockUser = {
      ...user,
      ...body,
      id: user.id,
      linkedin_sub: user.linkedin_sub,
      email: user.email,
      source: user.source,
      created_at: user.created_at,
      updated_at: new Date().toISOString(),
    };
    return NextResponse.json(mockUser);
  }
  const supabase = createAdminClient();

  const { data: currentUser } = await supabase.from("users").select("*").eq("id", user.id).single();

  const updates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  const wasIncomplete = isProfileIncomplete(user);

  if (body.full_name !== undefined) updates.full_name = body.full_name;
  // Company is never edited here. It is set only through work-email verification, then locked.
  if (body.job_title !== undefined) updates.job_title = body.job_title;
  if (body.about !== undefined) updates.about = body.about;
  if (body.professional_bio !== undefined) updates.professional_bio = body.professional_bio;
  if (body.resume_url !== undefined) updates.resume_url = body.resume_url;
  if (body.resume_text !== undefined) updates.resume_text = body.resume_text;
  if (body.profile_photo_url !== undefined) updates.profile_photo_url = body.profile_photo_url;
  if (body.tags !== undefined && Array.isArray(body.tags)) updates.tags = body.tags;
  if (body.open_to_referrals !== undefined) {
    const wantsOpen = body.open_to_referrals === true;
    const hasMatchText =
      !!(body.resume_text ?? currentUser?.resume_text)?.trim() || !!(body.about ?? currentUser?.about)?.trim();
    if (wantsOpen && !hasMatchText) {
      return NextResponse.json(
        { error: "Upload your resume or add an About section before you open to referrals." },
        { status: 400 }
      );
    }
    updates.open_to_referrals = wantsOpen;
  }

  // Persist humble scrapbook attributes inside profile_digest (JSONB) to ensure zero schema cache errors
  const profileDigest = { ...(currentUser?.profile_digest || {}) };
  if (body.help_offers !== undefined && Array.isArray(body.help_offers)) profileDigest.help_offers = body.help_offers;
  if (body.tinkering_with !== undefined && Array.isArray(body.tinkering_with)) profileDigest.tinkering_with = body.tinkering_with;
  if (body.ask_me_about !== undefined && Array.isArray(body.ask_me_about)) profileDigest.ask_me_about = body.ask_me_about;
  if (body.quick_chat_preference !== undefined) profileDigest.quick_chat_preference = body.quick_chat_preference;
  if (body.society_name !== undefined) profileDigest.society_name = body.society_name;
  updates.profile_digest = profileDigest;

  if (body.linkedin_profile_url !== undefined) {
    const given = typeof body.linkedin_profile_url === "string" ? body.linkedin_profile_url.trim() : "";
    const linkedin = given ? cleanLinkedInUrl(given) : null;
    if (given && !linkedin) {
      return NextResponse.json({ error: "Enter your LinkedIn profile link, like linkedin.com/in/your-name." }, { status: 400 });
    }
    updates.linkedin_profile_url = linkedin;
  }

  // The one summary field on the profile: what professionals see. Empty means "let AI write it".
  let rewriteSummary = false;
  if (typeof body.summary === "string") {
    const text = body.summary.trim();
    const canMarkOwn = !!currentUser && "summary_edited_at" in currentUser;
    if (!text) {
      rewriteSummary = true;
      if (canMarkOwn) updates.summary_edited_at = null;
    } else if (text !== (currentUser?.anonymous_summary ?? "").trim()) {
      const problem = ownSummaryProblem(text, [body.full_name ?? currentUser?.full_name, currentUser?.company, currentUser?.last_employer]);
      if (problem) return NextResponse.json({ error: problem }, { status: 400 });
      updates.anonymous_summary = text;
      updates.anonymous_summary_at = new Date().toISOString();
      if (canMarkOwn) updates.summary_edited_at = new Date().toISOString();
      // "Open to referrals" and the older matching screens look for an About text.
      const about = currentUser?.about?.trim();
      if (!about || about === currentUser?.anonymous_summary?.trim()) updates.about = text;
    }
  }

  // Portfolio link: saved now, read in the background. Ignored until its columns exist.
  let portfolioToRead: string | null = null;
  let portfolioRemoved = false;
  if (body.portfolio_url !== undefined && currentUser && "portfolio_url" in currentUser) {
    const given = typeof body.portfolio_url === "string" ? body.portfolio_url.trim() : "";
    const portfolio = given ? cleanPortfolioUrl(given) : null;
    if (given && !portfolio) {
      return NextResponse.json({ error: "Enter a public web address for your portfolio, like yourname.com or github.com/you." }, { status: 400 });
    }
    if (portfolio !== (currentUser.portfolio_url ?? null)) {
      const lastRead = Date.parse(currentUser.portfolio_read_at ?? "");
      if (portfolio && lastRead > Date.now() - 60_000) {
        return NextResponse.json({ error: "We're still reading your last link. Try again in a minute." }, { status: 429 });
      }
      updates.portfolio_url = portfolio;
      updates.portfolio_notes = null;
      if (portfolio) updates.portfolio_read_at = new Date().toISOString();
      portfolioToRead = portfolio;
      portfolioRemoved = !portfolio;
    }
  }

  const homeLat = body.home_lat !== undefined ? body.home_lat : currentUser?.home_lat;
  const homeLng = body.home_lng !== undefined ? body.home_lng : currentUser?.home_lng;
  const hasHomeCoordChanged = (body.home_lat !== undefined && Number(body.home_lat) !== Number(currentUser?.home_lat)) ||
                              (body.home_lng !== undefined && Number(body.home_lng) !== Number(currentUser?.home_lng));

  if (body.home_name !== undefined && body.home_name !== null) {
    updates.home_name = body.home_name;
  } else if (hasHomeCoordChanged && homeLat && homeLng) {
    const name = await reverseGeocode(Number(homeLat), Number(homeLng));
    if (name) {
      updates.home_name = name;
    }
  }
  if (body.home_lat !== undefined) updates.home_lat = body.home_lat;
  if (body.home_lng !== undefined) updates.home_lng = body.home_lng;

  const officeLat = body.office_lat !== undefined ? body.office_lat : currentUser?.office_lat;
  const officeLng = body.office_lng !== undefined ? body.office_lng : currentUser?.office_lng;
  const hasOfficeCoordChanged = (body.office_lat !== undefined && Number(body.office_lat) !== Number(currentUser?.office_lat)) ||
                                (body.office_lng !== undefined && Number(body.office_lng) !== Number(currentUser?.office_lng));

  if (body.office_name !== undefined && body.office_name !== null) {
    updates.office_name = body.office_name;
  } else if (hasOfficeCoordChanged && officeLat && officeLng) {
    const name = await reverseGeocode(Number(officeLat), Number(officeLng));
    if (name) {
      updates.office_name = name;
    }
  }
  if (body.office_lat !== undefined) updates.office_lat = body.office_lat;
  if (body.office_lng !== undefined) updates.office_lng = body.office_lng;

  if (body.active_location !== undefined) updates.active_location = body.active_location;
  if (body.visibility !== undefined) updates.visibility = body.visibility;

  if (body.anonymous_name !== undefined) {
    const cleanName = body.anonymous_name?.trim();
    if (!cleanName) {
      return NextResponse.json({ error: "Anonymous name cannot be blank." }, { status: 400 });
    }
    const { data: existing } = await supabase
      .from("users")
      .select("id")
      .ilike("anonymous_name", cleanName)
      .neq("id", user.id)
      .maybeSingle();

    if (existing) {
      return NextResponse.json({ error: "This anonymous name is already taken. Please choose another one." }, { status: 400 });
    }
    updates.anonymous_name = cleanName;
  }

  if (body.company !== undefined || body.job_title !== undefined || body.about !== undefined || body.resume_text !== undefined) {
    const finalTitle = body.job_title !== undefined ? body.job_title : currentUser?.job_title;
    const finalAbout = body.about !== undefined ? body.about : currentUser?.about;
    const finalResume = body.resume_text !== undefined ? body.resume_text : currentUser?.resume_text;
    
    const OPENAI_KEY = process.env.OPENAI_API_KEY;
    if (OPENAI_KEY) {
      const denseContext = finalResume ? `Resume: ${finalResume}` : `About: ${finalAbout || "None"}`;
      // No company name: it would pull people at similar employers together instead of people who do similar work.
      const textToEmbed = buildProfileEmbeddingText(finalTitle, denseContext);
      try {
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
          if (oaiData.data?.[0]?.embedding) {
            updates.embedding = oaiData.data[0].embedding;
          }
        }
      } catch (e) {
        console.error("Failed to generate user embedding", e);
      }
    }
  }

  // Refresh the anonymous summary and referral embedding whenever the text it is written from changes.
  const summaryInputsChanged =
    rewriteSummary ||
    portfolioRemoved ||
    updates.anonymous_summary !== undefined ||
    ["about", "resume_text", "professional_bio", "job_title", "tags"].some(
      (k) => body[k] !== undefined && JSON.stringify(body[k]) !== JSON.stringify(currentUser?.[k] ?? null)
    );
  if (summaryInputsChanged) {
    Object.assign(
      updates,
      await refreshReferralProfile(
        {
          company: currentUser?.company,
          full_name: body.full_name ?? currentUser?.full_name,
          job_title: body.job_title ?? currentUser?.job_title,
          tags: Array.isArray(body.tags) ? body.tags : currentUser?.tags,
          about: body.about ?? currentUser?.about,
          professional_bio: body.professional_bio ?? currentUser?.professional_bio,
          resume_text: body.resume_text ?? currentUser?.resume_text,
          portfolio_notes: updates.portfolio_url === undefined ? currentUser?.portfolio_notes : null,
          anonymous_summary: rewriteSummary ? null : ((updates.anonymous_summary as string) ?? currentUser?.anonymous_summary),
          // Just written counts as their own, even before the column exists.
          summary_edited_at: rewriteSummary ? null : ((updates.summary_edited_at ?? updates.anonymous_summary_at ?? currentUser?.summary_edited_at) as string | null),
        },
        [],
        { keepOnFailure: true }
      )
    );
  }

  const { data, error } = await supabase
    .from("users")
    .update(updates)
    .eq("id", user.id)
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  invalidateCachedUser(user.id);
  if (portfolioToRead) {
    const link = portfolioToRead;
    after(async () => {
      try {
        await readPortfolioAndRefresh(supabase, user.id, link);
      } catch (err) {
        console.error("Portfolio not read:", err instanceof Error ? err.message : err);
      }
      invalidateCachedUser(user.id);
    });
  }

  const responseData = {
    ...data,
    push_reward_claimed: Boolean(profileDigest.push_reward_claimed || profileDigest.rewarded_actions?.includes("push_notifications_enabled")),
    help_offers: profileDigest.help_offers || [],
    tinkering_with: profileDigest.tinkering_with || [],
    ask_me_about: profileDigest.ask_me_about || [],
    quick_chat_preference: profileDigest.quick_chat_preference || "chai",
    society_name: profileDigest.society_name || null,
  };

  const isIncompleteNow = isProfileIncomplete(responseData);
  if (wasIncomplete && !isIncompleteNow) {
    // Note: We don't await this so it doesn't block the API response
    initiateWelcomeMessage(user.id).catch(err => {
      console.error("Failed to initiate welcome message:", err);
    });
  }

  // Auto-seed company into company_ats_config if pioneer company
  if (body.company && body.company.trim()) {
    const rawCompany = body.company.trim();
    (async () => {
      try {
        const { data: existing } = await supabase
          .from("company_ats_config")
          .select("id")
          .ilike("company_name", rawCompany)
          .maybeSingle();

        if (!existing) {
          const { discoverAts } = await import("@/lib/ats-discovery");
          const ats = await discoverAts(rawCompany);
          if (ats && ats.provider && ats.provider !== "none") {
            await supabase.from("company_ats_config").upsert({
              company_name: rawCompany,
              provider: ats.provider,
              board_token_or_url: ats.board,
              scrape_notes: "Auto-discovered pioneer company on profile update"
            }, { onConflict: "company_name" });
          } else {
            // No verified careers URL: leave it unmapped for an admin to enter the real one.
            // Never guess a URL (e.g. <company>.com/careers), it is often wrong.
            await supabase.from("company_ats_config").upsert({
              company_name: rawCompany,
              provider: "none",
              board_token_or_url: "none",
              scrape_notes: "Career portal not found automatically; admin to add the real careers URL"
            }, { onConflict: "company_name" });
          }
        }
      } catch (e) {}
    })().catch(() => {});
  }

  const completeness = calculateProfileCompleteness(responseData);

  return NextResponse.json({
    ...responseData,
    completeness,
  });
}
