import { NextRequest, NextResponse } from "next/server";
import { getYT } from "@/lib/ytm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const KARAOKE_RE = /karaoke|instrumental|minus\s*one|backing\s*track|no\s*vocal|tanpa\s*vokal/i;

export async function GET(req: NextRequest) {
  const title = req.nextUrl.searchParams.get("title")?.trim() || "";
  const artist = req.nextUrl.searchParams.get("artist")?.trim() || "";
  if (!title) return NextResponse.json({ videoIds: [] });

  const cleanTitle = title
    .replace(/\s*[([][^)\]]*(official|lyric|video|audio|mv)[^)\]]*[)\]]/gi, "")
    .trim();
  const cleanArtist = artist === "Unknown Artist" ? "" : artist.split(",")[0].trim();

  try {
    const yt = await getYT();
    const ids: string[] = [];
    for (const suffix of ["karaoke", "instrumental"]) {
      const search = await yt.search(`${cleanTitle} ${cleanArtist} ${suffix}`.trim(), { type: "video" });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      for (const v of (search.videos || []) as any[]) {
        const id = v?.id;
        const vTitle = String(v?.title?.text || v?.title || "");
        if (typeof id === "string" && id.length === 11 && KARAOKE_RE.test(vTitle) && !ids.includes(id)) {
          ids.push(id);
        }
        if (ids.length >= 4) break;
      }
      if (ids.length >= 2) break;
    }
    return NextResponse.json({ videoIds: ids });
  } catch (err) {
    console.error("GET /api/karaoke error:", err);
    return NextResponse.json({ videoIds: [] });
  }
}
