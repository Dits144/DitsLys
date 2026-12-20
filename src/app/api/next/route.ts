import { NextRequest, NextResponse } from "next/server";
import { getUpNextTracks } from "@/lib/ytm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const videoId = req.nextUrl.searchParams.get("videoId")?.trim() || "";
  if (!videoId) return NextResponse.json({ tracks: [] });

  try {
    const tracks = await getUpNextTracks(videoId);
    return NextResponse.json({ tracks });
  } catch {
    return NextResponse.json({ tracks: [] });
  }
}
