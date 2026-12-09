import { ImageResponse } from "next/og";
import { getStory } from "@/lib/stories";
import { artDataUri } from "@/lib/story-art";

/** One story frame as a 1080 x 1920 image, for posting to an Instagram story. */
export async function GET(request: Request, { params }: { params: Promise<{ slug: string; n: string }> }) {
  const { slug, n } = await params;
  const story = getStory(slug);
  const frame = story?.frames[Number.parseInt(n, 10) - 1];
  if (!story || !frame) return new Response("Not found", { status: 404 });
  const isLast = frame === story.frames[story.frames.length - 1];
  const res = new ImageResponse(
    (
      <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", background: "linear-gradient(180deg,#EAF2FF 0%,#FFFFFF 60%)", alignItems: "center", padding: "140px 80px 120px" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={frame.image ?? artDataUri(frame.art)} width={820} height={820} alt="" />
        <div style={{ display: "flex", marginTop: 60, background: "#DCE9FF", color: "#1D4ED8", fontSize: 38, fontWeight: 700, padding: "10px 28px", borderRadius: 18 }}>{frame.chip}</div>
        <div style={{ display: "flex", marginTop: 40, fontSize: 84, fontWeight: 800, color: "#1E3A8A", textAlign: "center", lineHeight: 1.1 }}>{frame.headline}</div>
        <div style={{ display: "flex", marginTop: 32, fontSize: 44, color: "#3B5BDB", textAlign: "center", lineHeight: 1.3 }}>{frame.body}</div>
        {isLast && <div style={{ display: "flex", marginTop: "auto", fontSize: 52, fontWeight: 800, color: "#1D4ED8" }}>proxnet.in</div>}
      </div>
    ),
    { width: 1080, height: 1920 }
  );
  if (new URL(request.url).searchParams.get("download")) res.headers.set("Content-Disposition", `attachment; filename="proxnet-${slug}-${n}.png"`);
  return res;
}
