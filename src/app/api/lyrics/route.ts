import { NextRequest, NextResponse } from "next/server";
import { getYtmLyrics } from "@/lib/ytm";
import {
  cleanArtist,
  cleanTrackTitle,
  isRemixOrMashup,
  parseLrc,
  scoreCandidate,
  splitArtistTitle,
  versionTag,
  type LrcCandidate,
} from "@/lib/lyrics";
import type { LyricsResponse } from "@/types/music";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UA = { "User-Agent": "DitsLys/1.1 (https://github.com/Dits144/DitsLys)" };
const MIN_SCORE = 45;

async function lrclib<T>(path: string, params: Record<string, string>): Promise<T | null> {
  try {
    const res = await fetch(`https://lrclib.net/api/${path}?${new URLSearchParams(params).toString()}`, {
      headers: UA,
      next: { revalidate: 86400 },
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

function json(body: LyricsResponse, cache = true) {
  return NextResponse.json<LyricsResponse>(body, {
    headers: cache ? { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800" } : undefined,
  });
}

function plainFrom(c: LrcCandidate): string | null {
  if (c.plainLyrics) return c.plainLyrics;
  if (c.syncedLyrics) {
    const text = parseLrc(c.syncedLyrics)
      .map((l) => l.text)
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    return text || null;
  }
  return null;
}

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const videoId = q.get("videoId")?.trim() || "";
  const rawTitle = q.get("title")?.trim() || "";
  const rawArtist = q.get("artist")?.trim() || "";
  const duration = Number(q.get("duration") || 0);

  if (!rawTitle) return json({ synced: [], plain: null, source: "none" }, false);

  // DJ remixes / sped-up edits: studio timestamps never line up, so only use YT Music's own text.
  if (isRemixOrMashup(rawTitle)) {
    const ytmText = videoId ? await getYtmLyrics(videoId) : null;
    return json({
      synced: [],
      plain: ytmText,
      source: ytmText ? "ytmusic" : "none",
      note: ytmText ? "Versi remix: lirik ditampilkan tanpa sinkron." : undefined,
    });
  }

  const artistRaw = rawArtist.toLowerCase() === "unknown artist" || rawArtist === "N/A" ? "" : rawArtist;
  const split = splitArtistTitle(rawTitle, cleanArtist(artistRaw));
  const title = cleanTrackTitle(split.title);
  const artist = cleanArtist(split.artist);
  const version = versionTag(rawTitle);

  try {
    const getParams: Record<string, string> = { track_name: title, artist_name: artist };
    if (duration > 0) getParams.duration = String(Math.round(duration));
    const searchParams: Record<string, string> = { track_name: title };
    if (artist) searchParams.artist_name = artist;

    const [exact, searched] = await Promise.all([
      artist ? lrclib<LrcCandidate>("get", getParams) : Promise.resolve(null),
      lrclib<LrcCandidate[]>("search", searchParams),
    ]);
    let candidates: LrcCandidate[] = [...(exact ? [exact] : []), ...(Array.isArray(searched) ? searched : [])];
    // Few hits (e.g. artist spelled differently): broaden to a free-text search.
    if (candidates.length < 3) {
      const loose = await lrclib<LrcCandidate[]>("search", { q: `${title} ${artist}`.trim() });
      if (Array.isArray(loose)) candidates = candidates.concat(loose);
    }

    let bestSynced: { c: LrcCandidate; score: number } | null = null;
    let bestAny: { c: LrcCandidate; score: number; durationOk: boolean } | null = null;
    for (const c of candidates) {
      const { score, durationOk } = scoreCandidate(c, title, artist, duration, version);
      if (score < MIN_SCORE) continue;
      if (c.syncedLyrics && durationOk && (!bestSynced || score > bestSynced.score)) bestSynced = { c, score };
      if (!bestAny || score > bestAny.score) bestAny = { c, score, durationOk };
    }

    // 1. Synced lyrics from a recording with the same length: timestamps line up.
    if (bestSynced) {
      const synced = parseLrc(bestSynced.c.syncedLyrics || "");
      if (synced.length > 0) return json({ synced, plain: bestSynced.c.plainLyrics || null, source: "lrclib-synced" });
    }

    // 2. Same song, different length (music video with an intro, radio edit...).
    if (bestAny) {
      const diff =
        duration > 0 && bestAny.c.duration ? Math.abs(bestAny.c.duration - duration) : 0;
      if (bestAny.c.syncedLyrics && diff > 0 && diff <= 15) {
        // Close enough to be useful; the listener can nudge it with the sync buttons.
        return json({
          synced: parseLrc(bestAny.c.syncedLyrics),
          plain: bestAny.c.plainLyrics || null,
          source: "lrclib-synced",
          note: "Versi ini sedikit berbeda dari rekaman liriknya. Kalau kurang pas, atur dengan tombol sinkron.",
        });
      }
      const plain = plainFrom(bestAny.c);
      if (plain) {
        return json({
          synced: [],
          plain,
          source: "lrclib-plain",
          note: diff > 15 ? "Durasi versi ini berbeda jauh dari rekaman liriknya, jadi lirik ditampilkan tanpa sinkron." : undefined,
        });
      }
    }

    // 3. YouTube Music's own lyrics for this exact video.
    if (videoId) {
      const ytmText = await getYtmLyrics(videoId);
      if (ytmText) return json({ synced: [], plain: ytmText, source: "ytmusic" });
    }
    return json({ synced: [], plain: null, source: "none" });
  } catch {
    return json({ synced: [], plain: null, source: "error" }, false);
  }
}
