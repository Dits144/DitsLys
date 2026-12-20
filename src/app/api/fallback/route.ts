import { NextRequest, NextResponse } from "next/server";
import { getYT } from "@/lib/ytm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const title = req.nextUrl.searchParams.get("title")?.trim() || "";
  const artist = req.nextUrl.searchParams.get("artist")?.trim() || "";
  const excludeParam = req.nextUrl.searchParams.get("exclude") || "";
  const excluded = new Set(excludeParam.split(",").map((s) => s.trim()).filter(Boolean));

  if (!title) {
    return NextResponse.json({ videoIds: [] });
  }

  try {
    const yt = await getYT();
    const cleanTitle = title.replace(/\s*\(.*?\)\s*|\s*\[.*?\]\s*/g, " ").trim();
    const cleanArtist = artist === "Unknown Artist" ? "" : artist.split(",")[0].trim();
    const query = `${cleanTitle} ${cleanArtist} lyrics audio`.trim();

    const search = await yt.search(query, { type: "video" });
    const ids: string[] = [];

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const item of (search.videos || []) as any[]) {
      const id = item?.id;
      if (typeof id === "string" && id.length === 11 && !excluded.has(id) && !ids.includes(id)) {
        ids.push(id);
        if (ids.length >= 4) break;
      }
    }

    return NextResponse.json({ videoIds: ids });
  } catch (err) {
    console.error("GET /api/fallback error:", err);
    return NextResponse.json({ videoIds: [] });
  }
}
