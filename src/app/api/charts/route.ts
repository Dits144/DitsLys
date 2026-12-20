import { NextResponse } from "next/server";
import { getChartsShelves } from "@/lib/ytm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const shelves = await getChartsShelves();
    return NextResponse.json({ shelves });
  } catch (err) {
    console.error("GET /api/charts error:", err);
    return NextResponse.json({ shelves: [], error: "Failed to load charts" }, { status: 500 });
  }
}
