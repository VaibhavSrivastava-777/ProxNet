import { auth } from "./auth";
import { findUserByLinkedInSub, findUserById, findUserByEmail, ensureAdminUser, ensureNonAdminUser } from "./users";
import { getAdminSession, getNonAdminSession } from "./admin-session";
import { createAdminClient } from "./supabase/admin";
import { isSupabaseConfigured } from "./supabase/is-configured";
import type { User } from "./types";
import { getCachedUser, setCachedUser } from "./user-cache";

/** The signed-in user straight from the database. For their own profile, where a save must show at once. */
export async function getFreshUser(): Promise<User | null> {
  const user = await getCurrentUser();
  if (!user) return null;
  const row = await findUserById(user.id);
  return row ? { ...row, profile_photo_url: row.profile_photo_url || user.profile_photo_url } : user;
}

export async function getCurrentUser(): Promise<User | null> {
  const session = await auth();
  const sessionUserId = (session?.user as { id?: string } | undefined)?.id;
  if (session?.user && sessionUserId) {
    const cached = getCachedUser(sessionUserId);
    if (cached) return cached;
  }
  if (session?.user) {
    let user: User | null = null;
    if (session.user.linkedinSub) {
      user = await findUserByLinkedInSub(session.user.linkedinSub);
    }
    if (!user && (session.user as any).id) {
      user = await findUserById((session.user as any).id);
    }
    if (!user && session.user.email) {
      user = await findUserByEmail(session.user.email);
    }

    if (user) {
      // Sync OAuth picture (Google or LinkedIn) to user profile if missing
      const oauthPicture = session.user.image || (session.user as any).picture;
      if (!user.profile_photo_url && oauthPicture) {
        user.profile_photo_url = oauthPicture;
        if (isSupabaseConfigured()) {
          try {
            const supabase = createAdminClient();
            Promise.resolve(
              supabase.from("users").update({ profile_photo_url: oauthPicture }).eq("id", user.id)
            ).catch(() => {});
          } catch {
            // ignore async sync errors
          }
        }
      }
      if (sessionUserId) setCachedUser(sessionUserId, user);
      return user;
    }
  }
  
  const adminSession = await getAdminSession();
  if (adminSession) {
    return ensureAdminUser();
  }

  const nonAdminSession = await getNonAdminSession();
  if (nonAdminSession) {
    return ensureNonAdminUser();
  }

  return null;
}
