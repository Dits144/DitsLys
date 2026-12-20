import { NextResponse } from "next/server";
import { getHomeShelves } from "@/lib/ytm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const shelves = await getHomeShelves();
    return NextResponse.json({ shelves });
  } catch (err) {
    console.error("GET /api/home error:", err);
    return NextResponse.json({ shelves: [], error: "Failed to load home feed" }, { status: 500 });
  }
}
