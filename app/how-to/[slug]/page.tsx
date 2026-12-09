import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { StoryViewer } from "@/components/stories/StoryViewer";
import { getStory, STORIES } from "@/lib/stories";

const SITE = (process.env.NEXTAUTH_URL || "https://www.proxnet.in").replace(/\/$/, "");

export function generateStaticParams() {
  return STORIES.map((s) => ({ slug: s.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const story = getStory(slug);
  if (!story) return { title: "How to ProxNet" };
  const image = `${SITE}/api/stories/${story.slug}/og`;
  return {
    title: `${story.title} | ProxNet`,
    description: story.description,
    openGraph: {
      title: story.title,
      description: story.description,
      url: `${SITE}/how-to/${story.slug}`,
      siteName: "ProxNet",
      images: [{ url: image, width: 1200, height: 630, alt: story.title }],
    },
    twitter: { card: "summary_large_image", title: story.title, description: story.description, images: [image] },
  };
}

export default async function StoryPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const story = getStory(slug);
  if (!story) notFound();
  return <StoryViewer story={story} shareUrl={`${SITE}/how-to/${story.slug}?src=share`} />;
}
