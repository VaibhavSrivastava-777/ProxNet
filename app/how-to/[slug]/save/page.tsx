import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getStory } from "@/lib/stories";

export const metadata: Metadata = { title: "Save story images | ProxNet", robots: { index: false } };

/** The four frames as 1080 x 1920 images, for posting to an Instagram story. */
export default async function SavePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const story = getStory(slug);
  if (!story) notFound();
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-4 px-4 py-8">
      <Link href={`/how-to/${story.slug}`} className="text-sm font-semibold text-[var(--color-primary)] no-underline">← Back to the story</Link>
      <h1 className="text-h2 m-0">Save images for Instagram</h1>
      <p className="m-0 text-sm text-[var(--color-text-secondary)]">
        Save each image, then add them to an Instagram story in order. Instagram can&apos;t open a link from here, so the last frame carries the ProxNet address.
      </p>
      <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0">
        {story.frames.map((f, i) => (
          <li key={i} className="flex flex-col gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/stories/${story.slug}/frame/${i + 1}`} alt={f.headline} className="w-full rounded-xl border border-[var(--color-border-light)]" />
            <a
              href={`/api/stories/${story.slug}/frame/${i + 1}?download=1`}
              download={`proxnet-${story.slug}-${i + 1}.png`}
              className="btn btn-secondary btn-sm text-center no-underline"
            >
              Save image {i + 1}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
