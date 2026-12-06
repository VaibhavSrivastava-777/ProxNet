import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { getCurrentUser } from "@/lib/session";
import { LoginButton } from "@/components/auth/LoginButton";
import { isOnboardingIncomplete } from "@/lib/profile-validation";

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  "name": "ProxNet",
  "url": "https://www.proxnet.in",
  "applicationCategory": "BusinessApplication",
  "operatingSystem": "Web",
  "offers": {
    "@type": "Offer",
    "price": "0",
    "priceCurrency": "USD"
  },
  "description": "ProxNet is an anonymous referral marketplace. Verified professionals at your target companies meet strong candidates, anonymously, without cold messages or blind referrals."
};

const trustPoints = ["Verified work email", "Anonymous until you choose to share", "Ranked by fit for each role"];

const steps = [
  {
    title: "Verify your work email",
    body: "Sign in with Google and confirm your company with a one-time code. Only verified professionals can refer.",
  },
  {
    title: "Build your anonymous profile",
    body: "Add a summary, your skills and a resume. Givers see your summary and skills, never your name, employer or location.",
  },
  {
    title: "Get matched",
    body: "Candidates find insiders at the companies they want. Insiders see candidates ranked by fit for their open roles. You share your details only when you choose.",
  },
];

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ ref?: string }>;
}) {
  const params = await searchParams;
  const isInvite = params.ref === "invite";
  const session = await auth();

  if (session) {
    // Fetch profile to check completion
    const user = await getCurrentUser();
    const onboardingIncomplete = isOnboardingIncomplete(user);

    if (onboardingIncomplete) {
      redirect("/profile?onboarding=true");
    }

    redirect("/referrals");
  }

  return (
    <div className="min-h-screen">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      {isInvite && (
        <div
          className="animate-fadeIn border-b border-[var(--color-accent)] bg-[var(--color-accent-subtle)] px-4 py-3 text-center text-sm font-semibold text-[var(--color-accent)]"
        >
          A ProxNet member invited you. Sign in below to get started.
        </div>
      )}

      {/* Hero */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[var(--color-primary)] to-[#004182] px-4 pb-24 pt-20 text-center text-white sm:pb-32 sm:pt-28">
        <div className="absolute inset-0 bg-[url('data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCI+PGNpcmNsZSBjeD0iMSIgY3k9IjEiIHI9IjEiIGZpbGw9IiNmZmYiIGZpbGwtb3BhY2l0eT0iLjE1Ii8+PC9zdmc+')] bg-[length:24px_24px] opacity-20" />
        <div className="relative mx-auto max-w-3xl animate-fadeInUp">
          <p className="mb-4 text-xs font-bold uppercase tracking-[0.2em] text-white/80">Welcome to ProxNet</p>
          <h1 className="text-display mb-5 leading-tight text-white">Referrals, minus the guesswork.</h1>
          <p className="text-body-lg mx-auto mb-8 max-w-2xl text-white/90">
            Verified insiders meet strong candidates, anonymously.
            <br className="hidden sm:block" />
            No cold messages. No blind referrals.
          </p>

          <div className="flex flex-col items-center justify-center gap-4">
            <LoginButton className="btn btn-lg shadow-xl shadow-black/20" />
            <ul className="m-0 flex list-none flex-wrap justify-center gap-x-4 gap-y-2 p-0 text-sm font-medium text-white/85">
              {trustPoints.map((point) => (
                <li key={point} className="flex items-center gap-1.5">
                  <span aria-hidden="true" className="text-white/70">✓</span>
                  {point}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Two ways in */}
      <section className="bg-[var(--color-bg)] px-4 py-20">
        <div className="mx-auto max-w-4xl">
          <h2 className="text-h2 mb-3 text-center">Who ProxNet is for</h2>
          <p className="text-body mx-auto mb-12 max-w-xl text-center text-[var(--color-text-secondary)]">
            Whether you are looking for a role or already work somewhere worth referring to, ProxNet connects
            the two sides without the awkward first message.
          </p>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="card flex flex-col gap-3 border-b-[5px] border-[#8B7BD8] bg-[var(--color-surface)] p-6">
              <h3 className="text-h3 m-0 font-semibold">Looking for a job?</h3>
              <p className="text-body-sm m-0 text-[var(--color-text-secondary)]">
                Insiders at your target companies find you and send you an offer directly.
              </p>
              <p className="text-body-sm m-0 text-[var(--color-text-secondary)]">
                Browse insiders by company or role, and see which ones match what you are looking for.
              </p>
            </div>

            <div className="card flex flex-col gap-3 border-b-[5px] border-[#2E9E5B] bg-[var(--color-surface)] p-6">
              <h3 className="text-h3 m-0 font-semibold">Can you refer?</h3>
              <p className="text-body-sm m-0 text-[var(--color-text-secondary)]">
                See candidates ranked by fit for your open role. Refer people likely to get hired, and make your
                company&apos;s referral bonus more likely.
              </p>
              <p className="text-body-sm m-0 text-[var(--color-text-secondary)]">
                Many companies pay their employees a referral bonus when the person they refer is hired.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="border-t border-[var(--color-border-light)] bg-[var(--color-surface)] px-4 py-20">
        <div className="mx-auto max-w-4xl">
          <h2 className="text-h2 mb-3 text-center">How it works</h2>
          <p className="text-body mx-auto mb-12 max-w-lg text-center text-[var(--color-text-secondary)]">
            Three steps from sign-in to a referral conversation.
          </p>
          <ol className="m-0 grid list-none grid-cols-1 gap-8 p-0 md:grid-cols-3">
            {steps.map((step, index) => (
              <li key={step.title} className="flex flex-col gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--color-primary-subtle)] text-lg font-bold text-[var(--color-primary)] shadow">
                  {index + 1}
                </span>
                <h3 className="text-h3 m-0 font-semibold">{step.title}</h3>
                <p className="text-body-sm m-0 text-[var(--color-text-secondary)]">{step.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Privacy */}
      <section className="bg-[var(--color-bg)] px-4 py-20">
        <div className="mx-auto max-w-3xl text-center">
          <h2 className="text-h2 mb-3">Anonymous by design</h2>
          <p className="text-body mx-auto mb-10 max-w-xl text-[var(--color-text-secondary)]">
            Your profile works for you without exposing you. You decide what to share, and when.
          </p>
          <ul className="m-0 grid list-none grid-cols-1 gap-4 p-0 text-left sm:grid-cols-2">
            {[
              "Givers see your summary and skills, not your name or employer.",
              "Your location is never shown to givers.",
              "Your summary is written without personal identifiers.",
              "You stay anonymous until you choose to share your details.",
            ].map((item) => (
              <li key={item} className="card flex gap-3 p-4 text-sm text-[var(--color-text)]">
                <span aria-hidden="true" className="mt-0.5 text-[var(--color-primary)]">✓</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Bottom CTA */}
      <section className="flex flex-col items-center bg-[var(--color-surface)] px-4 py-24 text-center">
        <h2 className="text-h2 mb-4">Ready to get referred, or to refer someone?</h2>
        <p className="text-body mb-8 max-w-md text-[var(--color-text-secondary)]">
          Sign in with Google and complete your profile. Most of it takes about two minutes.
        </p>
        <LoginButton className="btn btn-lg" />
      </section>

      {/* Footer */}
      <footer className="flex flex-col items-center gap-4 border-t border-[var(--color-border-light)] bg-[var(--color-surface)] px-4 py-8 text-center text-[var(--color-text-tertiary)]">
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-sm">
          <Link href="/privacy" className="transition-colors hover:text-[var(--color-accent)]">Privacy</Link>
          <span>&bull;</span>
          <Link href="/delete-account" className="transition-colors hover:text-[var(--color-accent)]">Delete Account</Link>
          <span>&bull;</span>
          <Link href="/safety" className="transition-colors hover:text-[var(--color-accent)]">Safety</Link>
          <span>&bull;</span>
          <Link href="/disclaimer" className="transition-colors hover:text-[var(--color-accent)]">Disclaimer</Link>
          <span>&bull;</span>
          <a href="https://www.instagram.com/proxnet.connect/" target="_blank" rel="noopener noreferrer" className="transition-colors hover:text-[var(--color-accent)]">Contact Us</a>
        </div>
        <div className="text-body-sm flex items-center justify-center gap-1">
          <span>&copy; ProxNet {new Date().getFullYear()}</span>
          <span>. Built for professionals.</span>
        </div>
      </footer>
    </div>
  );
}
