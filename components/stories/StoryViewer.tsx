"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { artDataUri } from "@/lib/story-art";
import type { Story } from "@/lib/stories";

const FRAME_MS = 6000;

/**
 * Full-screen, swipeable story (Hopr style): progress bars, tap right or left to move, hold to pause,
 * a share menu, and a call to action on the last frame. Always light, whatever the app theme.
 */
export function StoryViewer({ story, shareUrl }: { story: Story; shareUrl: string }) {
  const router = useRouter();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [igNote, setIgNote] = useState<string | null>(null);
  const [caps, setCaps] = useState<{ link: boolean; files: boolean }>({ link: false, files: false });
  const [files, setFiles] = useState<File[] | null>(null);
  const pressedAt = useRef(0);
  const last = story.frames.length - 1;
  const frame = story.frames[index];

  const next = useCallback(() => setIndex((i) => Math.min(last, i + 1)), [last]);
  const prev = useCallback(() => setIndex((i) => Math.max(0, i - 1)), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") next();
      else if (e.key === "ArrowLeft") prev();
      else if (e.key === "Escape") setShareOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [next, prev]);

  const close = () => {
    if (window.history.length > 1) router.back();
    else router.push("/");
  };

  const message = `${story.shareText} ${shareUrl}`;

  // Opens our own share sheet (like Hopr's): WhatsApp, share the images, share the link, copy, save.
  // The frame images are fetched as soon as it opens, so sharing them still counts as a tap on the button.
  const openShare = () => {
    const link = typeof navigator !== "undefined" && typeof navigator.share === "function";
    const canFiles = typeof navigator !== "undefined" && typeof navigator.canShare === "function"
      ? navigator.canShare({ files: [new File([""], "x.png", { type: "image/png" })] })
      : false;
    setCaps({ link, files: canFiles });
    setShareOpen(true);
    if (canFiles) {
      Promise.all(
        story.frames.map(async (_, i) => {
          const res = await fetch(`/api/stories/${story.slug}/frame/${i + 1}`);
          const blob = await res.blob();
          return new File([blob], `proxnet-${story.slug}-${i + 1}.png`, { type: "image/png" });
        })
      )
        .then(setFiles)
        .catch(() => setFiles(null));
    }
  };
  // Instagram has no web share link like wa.me. On a phone we try its own share screen (an undocumented
  // link that Instagram may change); if the app does not open, the message is copied and the device share
  // sheet (or a note) takes over, so the person can still pick Instagram.
  const shareInstagram = async () => {
    setIgNote(null);
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
    } catch {
      // Clipboard unavailable.
    }
    const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (!mobile) {
      setIgNote("Link copied. Open Instagram and paste it in a message.");
      window.open("https://www.instagram.com/direct/inbox/", "_blank", "noopener");
      return;
    }
    let left = false;
    const onHide = () => {
      if (document.hidden) left = true;
    };
    document.addEventListener("visibilitychange", onHide);
    window.location.assign(`instagram://sharesheet?text=${encodeURIComponent(message)}`);
    window.setTimeout(() => {
      document.removeEventListener("visibilitychange", onHide);
      if (left) return;
      if (caps.link) shareLink();
      else setIgNote("Link copied. Open Instagram and paste it in a message.");
    }, 1500);
  };
  const shareLink = async () => {
    try {
      await navigator.share({ title: story.title, text: story.shareText, url: shareUrl });
    } catch {
      // Cancelled.
    }
  };
  const shareImages = async () => {
    if (!files) return;
    try {
      await navigator.share({ files, title: story.title, text: message });
    } catch {
      // Cancelled.
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-black">
      <div className="relative flex h-full w-full max-w-[440px] select-none flex-col overflow-hidden bg-white text-slate-900 sm:h-[min(100vh,860px)] sm:rounded-3xl">
        {/* Progress bars */}
        <div className="absolute inset-x-3 top-3 z-20 flex gap-1.5" aria-hidden="true">
          {story.frames.map((_, i) => (
            <div key={i} className="h-1 flex-1 overflow-hidden rounded-full bg-slate-300/70">
              <div
                key={`${i}-${index}`}
                className="h-full rounded-full bg-slate-800"
                style={
                  i < index
                    ? { width: "100%" }
                    : i === index
                      ? {
                          animation: `story-fill ${FRAME_MS}ms linear forwards`,
                          animationPlayState: paused || shareOpen ? "paused" : "running",
                        }
                      : { width: 0 }
                }
                onAnimationEnd={i === index ? next : undefined}
              />
            </div>
          ))}
        </div>

        {/* Header */}
        <div className="pointer-events-none absolute inset-x-0 top-6 z-20 flex items-center justify-between px-4">
          <span className="text-sm font-semibold text-slate-800">{story.title}</span>
          <div className="pointer-events-auto flex items-center gap-1">
            <button type="button" onClick={openShare} aria-label="Share" className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border-none bg-white/70 text-slate-800">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" />
                <line x1="8.6" y1="13.5" x2="15.4" y2="17.5" /><line x1="15.4" y1="6.5" x2="8.6" y2="10.5" />
              </svg>
            </button>
            <button type="button" onClick={close} aria-label="Close" className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border-none bg-white/70 text-2xl text-slate-800">
              ×
            </button>
          </div>
        </div>

        {/* Tap zones: left third goes back, the rest goes forward. Hold to pause. */}
        <div
          className="absolute inset-0 z-10 flex"
          onPointerDown={() => {
            pressedAt.current = Date.now();
            setPaused(true);
          }}
          onPointerUp={(e) => {
            setPaused(false);
            if (Date.now() - pressedAt.current > 250) return;
            const rect = e.currentTarget.getBoundingClientRect();
            if (e.clientX - rect.left < rect.width / 3) prev();
            else next();
          }}
          onPointerLeave={() => setPaused(false)}
          onPointerCancel={() => setPaused(false)}
        />

        {/* Art */}
        <div className="flex flex-[1.15] items-end justify-center bg-gradient-to-b from-sky-50 to-white px-6 pt-20">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={frame.image ?? artDataUri(frame.art)}
            alt=""
            draggable={false}
            className="max-h-full w-full max-w-[340px] object-contain"
          />
        </div>

        {/* Copy */}
        <div className="pointer-events-none relative z-20 flex flex-1 flex-col items-center gap-3 px-7 pb-8 pt-4 text-center">
          <span className="rounded-lg bg-sky-100 px-3 py-1 text-sm font-semibold text-blue-700">{frame.chip}</span>
          <h1 className="m-0 text-[28px] font-extrabold leading-tight text-blue-800">{frame.headline}</h1>
          <p className="m-0 text-base leading-snug text-blue-700/80">{frame.body}</p>
          {index === last && (
            <div className="pointer-events-auto mt-auto flex w-full flex-col gap-2 pt-3">
              <Link
                href={story.cta.href}
                className="flex min-h-[48px] items-center justify-center rounded-full bg-blue-700 px-6 text-base font-semibold text-white no-underline"
              >
                {story.cta.label}
              </Link>
              <button
                type="button"
                onClick={openShare}
                className="min-h-[44px] cursor-pointer border-none bg-transparent text-sm font-semibold text-blue-700"
              >
                Share with a colleague
              </button>
            </div>
          )}
        </div>

        {/* Share menu (when the device has no share sheet) */}
        {shareOpen && (
          <div className="absolute inset-0 z-30 flex items-end bg-black/40" onClick={() => setShareOpen(false)}>
            <div onClick={(e) => e.stopPropagation()} className="flex w-full flex-col gap-2 rounded-t-3xl bg-white p-5">
              <p className="m-0 text-base font-bold">Share this story</p>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(message)}`}
                target="_blank"
                rel="noreferrer"
                className="flex min-h-[48px] items-center justify-center rounded-full bg-[#25D366] px-5 text-base font-semibold text-white no-underline"
              >
                WhatsApp
              </a>
              <button
                type="button"
                onClick={shareInstagram}
                className="min-h-[48px] cursor-pointer rounded-full border-none bg-gradient-to-r from-[#F58529] via-[#DD2A7B] to-[#8134AF] px-5 text-base font-semibold text-white"
              >
                Instagram
              </button>
              {igNote && <p className="m-0 text-center text-sm text-slate-600">{igNote}</p>}
              {caps.files && (
                <button
                  type="button"
                  onClick={shareImages}
                  disabled={!files}
                  className="min-h-[48px] cursor-pointer rounded-full border border-slate-300 bg-white px-5 text-base font-semibold text-slate-800 disabled:opacity-50"
                >
                  {files ? "Share images via…" : "Preparing images…"}
                </button>
              )}
              {caps.link && (
                <button
                  type="button"
                  onClick={shareLink}
                  className="min-h-[48px] cursor-pointer rounded-full border border-slate-300 bg-white px-5 text-base font-semibold text-slate-800"
                >
                  Share link via…
                </button>
              )}
              {!caps.files && (
                <Link
                  href={`/how-to/${story.slug}/save`}
                  className="flex min-h-[48px] items-center justify-center rounded-full border border-slate-300 px-5 text-base font-semibold text-slate-800 no-underline"
                >
                  Save images
                </Link>
              )}
              <button
                type="button"
                onClick={copy}
                className="min-h-[48px] cursor-pointer rounded-full border border-slate-300 bg-white px-5 text-base font-semibold text-slate-800"
              >
                {copied ? "Link copied" : "Copy link"}
              </button>
              <button type="button" onClick={() => setShareOpen(false)} className="min-h-[44px] cursor-pointer border-none bg-transparent text-sm font-semibold text-slate-500">
                Close
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
