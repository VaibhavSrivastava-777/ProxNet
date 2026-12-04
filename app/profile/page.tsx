import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { ProfileView } from "@/components/profile/ProfileView";

export default async function ProfilePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  return (
    <main className="mx-auto max-w-2xl px-4 pb-24 pt-6">
      <ProfileView initialUser={user} />
    </main>
  );
}
