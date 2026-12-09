/** "How to ProxNet" stories: short swipeable explainers, shareable as a link or as images. */

export type StoryFrame = {
  chip: string;
  headline: string;
  body: string;
  /** Key of the built-in placeholder illustration. */
  art: "colleague" | "email" | "private" | "start" | "door" | "search" | "mask" | "join";
  /** Optional finished artwork (for example /stories/get-verified/1.png). Replaces the placeholder when set. */
  image?: string;
};

export type Story = {
  slug: string;
  title: string;
  description: string;
  /** Short line used as the share message. */
  shareText: string;
  cta: { label: string; href: string };
  frames: StoryFrame[];
};

const CHIP = "How to ProxNet";

export const STORIES: Story[] = [
  {
    slug: "get-verified",
    title: "How to ProxNet: Get verified",
    description: "Verify your work email in about a minute and help colleagues get referred.",
    shareText: "Verify your work email on ProxNet and help people get referred. Takes about a minute.",
    cta: { label: "Verify my work email", href: "/referrals" },
    frames: [
      {
        chip: CHIP,
        headline: "Someone you know needs a referral",
        body: "Job seekers look for people who work at the company they want. That could be you.",
        art: "colleague",
      },
      {
        chip: CHIP,
        headline: "Verify with your work email",
        body: "Enter your company email, then the one-time code we send. It takes about a minute.",
        art: "email",
      },
      {
        chip: CHIP,
        headline: "Your email stays private",
        body: "People only see a verified tick. We never show your work email.",
        art: "private",
      },
      {
        chip: CHIP,
        headline: "Start referring",
        body: "Offer a referral to a strong candidate, or accept requests. Referral bonuses are set by your company.",
        art: "start",
      },
    ],
  },
  {
    slug: "why-proxnet",
    title: "How to ProxNet: Why ProxNet",
    description: "Get referred, or refer someone, without the awkward cold messages. Join ProxNet.",
    shareText: "I use ProxNet to get and give job referrals. Take a look:",
    cta: { label: "Join ProxNet", href: "/login" },
    frames: [
      {
        chip: CHIP,
        headline: "A referral can open the door",
        body: "It puts your resume in front of the right person. Asking for one is the hard part.",
        art: "door",
      },
      {
        chip: CHIP,
        headline: "Find people who work there",
        body: "Pick a job, see verified professionals at that company, and ask in one tap.",
        art: "search",
      },
      {
        chip: CHIP,
        headline: "Stay anonymous until they accept",
        body: "Your name stays hidden until a professional accepts your request.",
        art: "mask",
      },
      {
        chip: CHIP,
        headline: "Get referred. Or refer.",
        body: "Join to find your next role, or help someone and earn the referral bonus your company offers.",
        art: "join",
      },
    ],
  },
];

export function getStory(slug: string): Story | undefined {
  return STORIES.find((s) => s.slug === slug);
}
