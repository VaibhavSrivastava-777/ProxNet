import { auth } from "@/lib/auth";
import { findUserById } from "@/lib/users";
import { BlockedUserScreen } from "@/components/BlockedUserScreen";

/**
 * Replaces the page with a notice for blocked accounts. Placed before the page, not around it: wrapping the page in a
 * Suspense boundary that also showed it as the fallback mounted every page twice and dropped anything typed meanwhile.
 */
export async function BlockedUserGate() {
  const session = await auth();
  if (!session?.user?.id) return null;
  const user = await findUserById(session.user.id);
  if (!user?.is_blocked) return null;
  return (
    <>
      <style>{".main-content:not(.blocked-notice){display:none}"}</style>
      <BlockedUserScreen />
    </>
  );
}
