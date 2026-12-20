import { NextRequest, NextResponse } from "next/server";
import { getYT } from "@/lib/ytm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const KARAOKE_RE = /karaoke|instrumental|minus\s*one|backing\s*track|no\s*vocal|tanpa\s*vokal|off\s*vocal/i;
// Uploads that are usually a different arrangement, so lyrics won't line up.
const AVOID_RE = /\b(cover|live|remix|dj|koplo|slowed|speed\s*up|sped\s*up|8d|piano|acoustic|akustik|tutorial|lesson|chord)\b/i;

function seconds(v: unknown): number {
  // youtubei.js exposes duration as { seconds } or a "m:ss" text
  const d = (v as { duration?: { seconds?: number; text?: string } | string })?.duration;
  if (typeof d === "object" && d && typeof d.seconds === "number") return d.seconds;
  const text = typeof d === "string" ? d : typeof d === "object" && d ? d.text : undefined;
  if (typeof text === "string" && /^\d{1,2}(:\d{2}){1,2}$/.test(text)) {
    return text.split(":").map(Number).reduce((a, n) => a * 60 + n, 0);
  }
  return 0;
}

export async function GET(req: NextRequest) {
  const title = req.nextUrl.searchParams.get("title")?.trim() || "";
  const artist = req.nextUrl.searchParams.get("artist")?.trim() || "";
  const target = Number(req.nextUrl.searchParams.get("duration") || 0);
  if (!title) return NextResponse.json({ videoIds: [], durations: [] });

  const cleanTitle = title
    .replace(/\s*[([][^)\]]*(official|lyric|video|audio|mv|feat|ft\.)[^)\]]*[)\]]/gi, "")
    .trim();
  const cleanArtist = artist === "Unknown Artist" || artist === "N/A" ? "" : artist.split(",")[0].trim();

  try {
    const yt = await getYT();
    const found: { id: string; dur: number; avoid: boolean }[] = [];
    for (const suffix of ["karaoke", "instrumental"]) {
      const search = await yt.search(`${cleanTitle} ${cleanArtist} ${suffix}`.trim(), { type: "video" });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      for (const v of (search.videos || []) as any[]) {
        const id = v?.id;
        const vTitle = String(v?.title?.text || v?.title || "");
        if (typeof id === "string" && id.length === 11 && KARAOKE_RE.test(vTitle) && !found.some((f) => f.id === id)) {
          found.push({ id, dur: seconds(v), avoid: AVOID_RE.test(vTitle) });
        }
      }
      if (found.filter((f) => !f.avoid).length >= 4) break;
    }

    // Prefer the upload whose length is closest to the original: then the synced lyrics
    // still line up. Way-off lengths (>25s) are dropped when we know the original length.
    const ranked = found
      .filter((f) => !(target > 0 && f.dur > 0 && Math.abs(f.dur - target) > 25))
      .sort((a, b) => {
        if (a.avoid !== b.avoid) return a.avoid ? 1 : -1;
        if (target > 0) {
          const da = a.dur > 0 ? Math.abs(a.dur - target) : 999;
          const db = b.dur > 0 ? Math.abs(b.dur - target) : 999;
          return da - db;
        }
        return 0;
      })
      .slice(0, 4);

    return NextResponse.json({ videoIds: ranked.map((f) => f.id), durations: ranked.map((f) => f.dur) });
  } catch (err) {
    console.error("GET /api/karaoke error:", err);
    return NextResponse.json({ videoIds: [], durations: [] });
  }
}
