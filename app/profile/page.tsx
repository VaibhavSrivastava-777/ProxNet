import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { ProfileView } from "@/components/profile/ProfileView";

export default async function ProfilePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  return (
    <main className="mx-auto max-w-2xl px-4 pb-24 pt-8">
      <header className="mb-6">
        <h1 className="text-h2 m-0">Profile</h1>
        <p className="text-caption m-0">Your name, role and verified company.</p>
      </header>
      <ProfileView initialUser={user} />
    </main>
  );
}
