import { NextRequest, NextResponse } from "next/server";
import { browseEntity } from "@/lib/ytm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id")?.trim() || "";
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

  try {
    const detail = await browseEntity(id);
    return NextResponse.json(detail);
  } catch (err) {
    console.error("GET /api/browse error:", err);
    return NextResponse.json({ error: "Failed to browse" }, { status: 500 });
  }
}
