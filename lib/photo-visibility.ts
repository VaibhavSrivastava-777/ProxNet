/**
 * Profile photos are hidden by default. A photo is shown to other people only when the
 * professional has turned on "Show my photo on ProxNet" (stored as visibility.showPhoto === true).
 *
 * Use publicPhotoUrl() for any photo that another person can see. The owner's own
 * profile can always show their photo.
 */
export type PhotoVisibilitySource = {
  profile_photo_url?: string | null;
  visibility?: { showPhoto?: boolean } | null;
};

export function showsPhotoToOthers(user: PhotoVisibilitySource | null | undefined): boolean {
  return user?.visibility?.showPhoto === true;
}

export function publicPhotoUrl(user: PhotoVisibilitySource | null | undefined): string | null {
  if (!user || !showsPhotoToOthers(user)) return null;
  return user.profile_photo_url || null;
}
