import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy Policy — ProxNet",
  description: "Learn how ProxNet collects, uses, and safeguards your proximity networking data.",
};

export default function PrivacyPolicyPage() {
  return (
    <div className="w-full max-w-4xl mx-auto px-4 py-8 md:py-12 animate-fadeIn">
      {/* Back Button */}
      <div className="mb-6">
        <Link 
          href="/" 
          className="inline-flex items-center gap-2 text-body-sm font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-hover)] transition-colors"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <line x1="19" y1="12" x2="5" y2="12" />
            <polyline points="12 19 5 12 12 5" />
          </svg>
          <span>Back to Home</span>
        </Link>
      </div>

      {/* Main Card */}
      <div className="bg-[var(--color-surface)] border border-[var(--color-border-light)] rounded-2xl p-6 md:p-10 shadow-card flex flex-col gap-6">
        <div className="border-b border-[var(--color-border-light)] pb-6">
          <h1 className="text-h1 m-0 flex items-center gap-3">
            <span className="text-[var(--color-accent)]">🛡️</span> Privacy Policy
          </h1>
          <p className="text-caption text-[var(--color-text-secondary)] mt-2 m-0">
            Last Updated: December 22, 2026
          </p>
        </div>

        <div className="flex flex-col gap-6 text-body text-[var(--color-text)] leading-relaxed">
          <p className="m-0 font-medium">
            At ProxNet, we believe your professional network should be close to home, and your personal data should remain secure. This Privacy Policy details how we collect, process, and protect your information when using the ProxNet mobile app and web services.
          </p>

          <section>
            <h2 className="text-h3 font-bold text-[var(--color-primary)] m-0 mb-3">1. Information We Collect</h2>
            <p className="m-0 mb-3">
              To provide a proximity-based networking experience, we collect information you provide directly and data generated automatically:
            </p>
            <ul className="list-disc pl-5 flex flex-col gap-2 m-0">
              <li>
                <strong>Profile Information:</strong> Professional details such as full name, job title, company, profile photo, and LinkedIn URL.
              </li>
              <li>
                <strong>Location Data:</strong> With your permission, we collect precise or approximate proximity coordinates (home, office, or current location) to show other users within a certain radius.
              </li>
              <li>
                <strong>Interaction Data:</strong> Details of the questions you post, responses, and chats initiated within the platform.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="text-h3 font-bold text-[var(--color-primary)] m-0 mb-3">2. How We Use Your Information</h2>
            <p className="m-0 mb-3">
              We process your data strictly to facilitate local professional matchmaking:
            </p>
            <ul className="list-disc pl-5 flex flex-col gap-2 m-0">
              <li>To calculate distances between professionals and show proximity matches.</li>
              <li>To enable anonymous or real-name direct messaging and local QA boards.</li>
              <li>To send push notifications for new message requests and community responses.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-h3 font-bold text-[var(--color-primary)] m-0 mb-3">3. Data Sharing & Privacy Controls</h2>
            <p className="m-0">
              ProxNet does <strong>not</strong> sell, trade, or rent your personal information to third parties. Other members see your job title and company. Your name is hidden from them until a referral between you is accepted, unless you turn on &ldquo;Show my name&rdquo; in your profile. Your photo is hidden unless you turn it on. Anything you post under your own name, such as an event or a comment, shows your name.
            </p>
          </section>

          <section>
            <h2 className="text-h3 font-bold text-[var(--color-primary)] m-0 mb-3">4. Your Data Deletion Rights</h2>
            <p className="m-0">
              You have the right to request the complete deletion of your account and personal information at any time. To exercise this right, please visit our dedicated{" "}
              <Link href="/delete-account" className="text-[var(--color-primary)] font-semibold hover:underline">
                Account Deletion Page
              </Link>{" "}
              to initiate a deletion request.
            </p>
          </section>

          <section id="resume-data">
            <h2 className="text-h3 font-bold text-[var(--color-primary)] m-0 mb-3">5. Resume and Job Analysis Data</h2>
            <p className="m-0 mb-3">
              The job-fit analysis compares your resume with a job you choose. These are the terms for that data:
            </p>
            <ul className="list-disc pl-5 flex flex-col gap-2 m-0">
              <li>
                <strong>What we hold:</strong> the resume text on your profile, the job link or description you paste, and the analysis result (fit score, strengths, gaps, keywords, resume tips and message draft). We do not store the job page or the job description text you paste.
              </li>
              <li>
                <strong>Purpose:</strong> only to produce your analysis and to show whether a verified insider works at the company. We do not use your resume to rank you for other members, to build a public profile or for advertising.
              </li>
              <li>
                <strong>Who can see it:</strong> only you. Other members never see your resume or your analysis. Internal reports show company names and counts only.
              </li>
              <li>
                <strong>AI processing:</strong> to produce the analysis, your resume and the job text are sent to our AI provider, Anthropic, and are not used to train models.
              </li>
              <li>
                <strong>Retention:</strong> analysis results are deleted automatically 90 days after they are created. Your resume stays on your profile until you replace or remove it.
              </li>
              <li>
                <strong>Deletion:</strong> you can replace or remove your resume on your profile at any time. Deleting your account deletes your analysis results. For faster removal of a result, contact us using the details below.
              </li>
              <li>
                <strong>Links we read:</strong> we fetch only the public web page at the link you give us. We do not crawl job boards.
              </li>
            </ul>
          </section>

          <section id="work-email">
            <h2 className="text-h3 font-bold text-[var(--color-primary)] m-0 mb-3">6. Work Email Verification</h2>
            <p className="m-0 mb-3">Verifying is optional. It is needed only to refer other people.</p>
            <ul className="list-disc pl-5 flex flex-col gap-2 m-0">
              <li>
                <strong>What we do with your address:</strong> we use it to send a one-time code. We do not save it. We keep your company&apos;s domain, the date you verified, and a scrambled fingerprint of the address that stops it being used for a second account and cannot be turned back into the address.
              </li>
              <li>
                <strong>On your device:</strong> while a code is valid, your own device remembers the address so you can return to the code step. It is cleared once you verify, or the next time you open that step after the code expires.
              </li>
              <li>
                <strong>Your employer:</strong> we do not contact them. The code email arrives in your work inbox, so your company may be able to see it there.
              </li>
              <li>
                <strong>Delivery:</strong> our email provider, Resend, sends the message and may keep its own delivery record for a limited time.
              </li>
              <li>
                <strong>Steps we count:</strong> we record which verification steps you reach and the type of any error, to find where people get stuck. This never includes your address or code, and is deleted after 90 days.
              </li>
            </ul>
          </section>

          <section id="profile-links">
            <h2 className="text-h3 font-bold text-[var(--color-primary)] m-0 mb-3">7. Portfolio and LinkedIn Links</h2>
            <p className="m-0">
              Both are optional. A professional sees them only after accepting your referral. If you add a portfolio link, our page reader (Firecrawl) opens that public page once and our AI provider (OpenAI) notes the skills and work it shows, to improve your job matches. We do not read LinkedIn pages. Remove the link in your profile to delete it and the notes.
            </p>
          </section>

          <section id="anonymous-broadcast">
            <h2 className="text-h3 font-bold text-[var(--color-primary)] m-0 mb-3">8. Anonymous Broadcast</h2>
            <p className="m-0 mb-3">Off unless you start it. It ends after 14 days, or whenever you stop it.</p>
            <ul className="list-disc pl-5 flex flex-col gap-2 m-0">
              <li>
                <strong>What it does:</strong> our AI compares your profile with open jobs and sends referral requests for you to verified professionals at those companies. While it is on, verified professionals can also find your anonymous card and offer you a referral.
              </li>
              <li>
                <strong>What they see:</strong> your job title, skills, an anonymous summary, and how well you fit the job. Not your name, photo, employer, resume or contact details. If a professional accepts, a chat opens and they see your name.
              </li>
              <li>
                <strong>Who never receives it:</strong> people at your current employer, and at any company you ask us to leave out.
              </li>
              <li>
                <strong>AI processing:</strong> your job title, target roles, skills and anonymous summary are sent to our AI provider, Anthropic, with the job descriptions. Your name and resume are not.
              </li>
            </ul>
          </section>

          <section className="border-t border-[var(--color-border-light)] pt-6 mt-4">
            <h2 className="text-h3 font-bold text-[var(--color-primary)] m-0 mb-2">Contact Us</h2>
            <p className="m-0">
              If you have any questions regarding this Privacy Policy or our data practices, contact us at:{" "}
              <a href="mailto:ProxNet.connect@gmail.com" className="text-[var(--color-primary)] font-semibold hover:underline">
                ProxNet.connect@gmail.com
              </a>
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
