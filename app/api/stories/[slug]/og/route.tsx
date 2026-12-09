import { ImageResponse } from "next/og";
import { getStory } from "@/lib/stories";
import { artDataUri } from "@/lib/story-art";

/** 1200 x 630 link preview for a story (WhatsApp, X, LinkedIn). */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const story = getStory(slug);
  if (!story) return new Response("Not found", { status: 404 });
  const first = story.frames[0];
  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", background: "linear-gradient(135deg,#EAF2FF,#FFFFFF)", padding: 64, alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 24, width: 640 }}>
          <div style={{ display: "flex", alignSelf: "flex-start", background: "#DCE9FF", color: "#1D4ED8", fontSize: 30, fontWeight: 700, padding: "8px 20px", borderRadius: 14 }}>How to ProxNet</div>
          <div style={{ display: "flex", fontSize: 68, fontWeight: 800, color: "#1E3A8A", lineHeight: 1.1 }}>{story.title.replace("How to ProxNet: ", "")}</div>
          <div style={{ display: "flex", fontSize: 32, color: "#3B5BDB" }}>{story.description}</div>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={artDataUri(first.art)} width={440} height={440} alt="" />
      </div>
    ),
    { width: 1200, height: 630 }
  );
}
