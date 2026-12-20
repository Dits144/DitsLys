import { NextRequest, NextResponse } from "next/server";
import { searchMusic } from "@/lib/ytm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get("q")?.trim() || "";
  const filter = req.nextUrl.searchParams.get("filter")?.trim() || undefined;
  if (!q) return NextResponse.json({ shelves: [] });

  try {
    const shelves = await searchMusic(q, filter);
    return NextResponse.json({ shelves });
  } catch (err) {
    console.error("GET /api/search error:", err);
    return NextResponse.json({ shelves: [], error: "Search failed" }, { status: 500 });
  }
}
