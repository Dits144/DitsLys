import { NextRequest, NextResponse } from "next/server";
import type { SponsorSegment } from "@/types/music";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const videoId = req.nextUrl.searchParams.get("videoId")?.trim() || "";
  if (!videoId) return NextResponse.json({ segments: [] });

  try {
    const categories = JSON.stringify(["music_offtopic", "sponsor", "intro", "outro"]);
    const url = `https://sponsor.ajay.app/api/skipSegments?videoID=${encodeURIComponent(videoId)}&categories=${encodeURIComponent(categories)}`;
    const res = await fetch(url, { next: { revalidate: 3600 } });
    if (!res.ok) return NextResponse.json({ segments: [] });

    const data = await res.json();
    const segments: SponsorSegment[] = Array.isArray(data)
      ? data.map((s) => ({
          start: Number(s.segment?.[0] ?? 0),
          end: Number(s.segment?.[1] ?? 0),
          category: String(s.category || "sponsor"),
        }))
      : [];

    return NextResponse.json({ segments });
  } catch {
    return NextResponse.json({ segments: [] });
  }
}
