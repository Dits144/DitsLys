import { NextRequest, NextResponse } from "next/server";
import { getRelatedShelves } from "@/lib/ytm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const videoId = req.nextUrl.searchParams.get("videoId")?.trim() || "";
  if (!videoId) return NextResponse.json({ shelves: [] });

  try {
    const shelves = await getRelatedShelves(videoId);
    return NextResponse.json({ shelves });
  } catch {
    return NextResponse.json({ shelves: [] });
  }
}
