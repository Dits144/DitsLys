import { NextRequest, NextResponse } from "next/server";
import { browseEntity, getYT, pickThumb, textOf } from "@/lib/ytm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const rawUrl = req.nextUrl.searchParams.get("url")?.trim() || "";
  if (!rawUrl) return NextResponse.json({ error: "Missing URL" }, { status: 400 });

  try {
    const parsed = new URL(rawUrl);
    const listId = parsed.searchParams.get("list");
    const videoId = parsed.searchParams.get("v");

    if (listId) {
      const detail = await browseEntity(listId);
      return NextResponse.json({ kind: "collection", detail });
    }

    const pathMatch = parsed.pathname.match(/\/(channel|browse)\/(UC[\w-]+|MPRE[\w-]+|VL[\w-]+)/);
    if (pathMatch) {
      const detail = await browseEntity(pathMatch[2]);
      return NextResponse.json({ kind: "collection", detail });
    }

    if (videoId) {
      const yt = await getYT();
      const info = await yt.getBasicInfo(videoId);
      return NextResponse.json({
        kind: "track",
        track: {
          id: videoId,
          title: textOf(info.basic_info.title) || "Imported Track",
          artist: info.basic_info.author || "Unknown Artist",
          durationSec: info.basic_info.duration || undefined,
          thumbnail: pickThumb(info.basic_info.thumbnail, videoId),
        },
      });
    }

    return NextResponse.json({ error: "Unsupported YouTube/YT Music URL" }, { status: 400 });
  } catch (err) {
    console.error("GET /api/resolve error:", err);
    return NextResponse.json({ error: "Invalid or unreachable URL" }, { status: 400 });
  }
}
