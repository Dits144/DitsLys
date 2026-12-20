import { NextRequest, NextResponse } from "next/server";
import { getYtmLyrics } from "@/lib/ytm";
import type { LyricLine, LyricsResponse } from "@/types/music";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface LrcCandidate {
  trackName?: string;
  artistName?: string;
  duration?: number;
  syncedLyrics?: string;
  plainLyrics?: string;
}

function parseLrc(lrc: string): LyricLine[] {
  const lines: LyricLine[] = [];
  const regex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)/;
  for (const raw of lrc.split(/\r?\n/)) {
    const m = raw.match(regex);
    if (!m) continue;
    const min = Number(m[1]);
    const sec = Number(m[2]);
    const ms = m[3] ? Number(m[3].padEnd(3, "0")) / 1000 : 0;
    const text = (m[4] || "").trim();
    if (!text) continue;
    lines.push({ timeSec: min * 60 + sec + ms, text });
  }
  return lines.sort((a, b) => a.timeSec - b.timeSec);
}

function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanTrackTitle(raw: string): string {
  return raw
    .replace(/\s*\((official|music|lyric|lyrics|audio|video|mv|hd|4k|live|visualizer)[^)]*\)/gi, "")
    .replace(/\s*\[(official|music|lyric|lyrics|audio|video|mv|hd|4k|live|visualizer)[^\]]*\]/gi, "")
    .replace(/\s*(feat\.|ft\.)\s+.+$/i, "")
    .replace(/[\u{1F300}-\u{1FAFF}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isRemixOrMashup(title: string): boolean {
  return /\b(dj|remix|mashup|megamix|full\s*album|speed\s*up|sped\s*up|slowed|reverb|nightcore|koplo|breakbeat|jedag\s*jedug|tiktok)\b/i.test(
    title
  );
}

function wordOverlap(a: string, b: string): number {
  const wa = new Set(normalize(a).split(" ").filter((w) => w.length > 1));
  const wb = new Set(normalize(b).split(" ").filter((w) => w.length > 1));
  if (wa.size === 0 || wb.size === 0) return 0;
  let common = 0;
  for (const w of wa) {
    if (wb.has(w)) common += 1;
  }
  return common / Math.max(wa.size, wb.size);
}

function scoreCandidate(
  cand: LrcCandidate,
  cleanTitle: string,
  cleanArtist: string,
  targetDuration: number
): number {
  const candTitle = cand.trackName || "";
  const candArtist = cand.artistName || "";
  if (!cand.syncedLyrics && !cand.plainLyrics) return -1;

  const titleSim = wordOverlap(cleanTitle, candTitle);
  const normTitle = normalize(cleanTitle);
  const normCandTitle = normalize(candTitle);
  const exactTitle = normTitle === normCandTitle || normCandTitle.includes(normTitle);

  if (titleSim < 0.6 && !exactTitle) return -1;

  // Artist check when we have a real artist name
  let artistScore = 0;
  if (cleanArtist && cleanArtist.toLowerCase() !== "unknown artist") {
    const artistSim = wordOverlap(cleanArtist, candArtist);
    const normA = normalize(cleanArtist);
    const normCA = normalize(candArtist);
    const artistMatch = artistSim >= 0.4 || normCA.includes(normA) || normA.includes(normCA);
    if (!artistMatch && !exactTitle) return -1;
    artistScore = artistMatch ? 40 : -20;
  }

  // Duration accuracy check (critical so synced lyrics align with audio!)
  let durationScore = 0;
  if (targetDuration > 0 && typeof cand.duration === "number" && cand.duration > 0) {
    const diff = Math.abs(cand.duration - targetDuration);
    if (diff > 18) return -1; // Reject recordings with totally different lengths/tempos
    if (diff <= 3) durationScore = 35;
    else if (diff <= 8) durationScore = 20;
    else durationScore = 5;
  }

  const syncedBonus = cand.syncedLyrics ? 15 : 0;
  return titleSim * 50 + (exactTitle ? 25 : 0) + artistScore + durationScore + syncedBonus;
}

export async function GET(req: NextRequest) {
  const videoId = req.nextUrl.searchParams.get("videoId")?.trim() || "";
  const title = req.nextUrl.searchParams.get("title")?.trim() || "";
  const artist = req.nextUrl.searchParams.get("artist")?.trim() || "";
  const duration = Number(req.nextUrl.searchParams.get("duration") || 0);

  if (!title) {
    return NextResponse.json<LyricsResponse>({ synced: [], plain: null, source: "none" });
  }

  const cleanTitle = cleanTrackTitle(title);
  const cleanArtist = artist
    .split(",")[0]
    .replace(/\s*-\s*topic$/i, "")
    .trim();

  // For DJ remixes / mashups / speed-up edits, studio LRCLIB timestamps won't match;
  // only check YouTube Music's own attached lyrics for that exact videoId.
  if (isRemixOrMashup(title)) {
    const ytmText = videoId ? await getYtmLyrics(videoId) : null;
    return NextResponse.json<LyricsResponse>({
      synced: [],
      plain: ytmText,
      source: ytmText ? "ytmusic" : "none",
    });
  }

  try {
    let best: LrcCandidate | null = null;

    // 1. Exact lookup via LRCLIB /api/get
    if (cleanArtist && cleanArtist.toLowerCase() !== "unknown artist") {
      const params = new URLSearchParams({
        track_name: cleanTitle,
        artist_name: cleanArtist,
      });
      if (duration > 0) params.set("duration", String(Math.round(duration)));

      const res = await fetch(`https://lrclib.net/api/get?${params.toString()}`, {
        headers: { "User-Agent": "DitsLys/1.0 (https://ditslys.vercel.app)" },
        next: { revalidate: 3600 },
      });
      if (res.ok) {
        const cand = (await res.json()) as LrcCandidate;
        if (scoreCandidate(cand, cleanTitle, cleanArtist, duration) >= 40) {
          best = cand;
        }
      }
    }

    // 2. Scored search lookup via LRCLIB /api/search
    if (!best) {
      const searchParams = new URLSearchParams({ track_name: cleanTitle });
      if (cleanArtist && cleanArtist.toLowerCase() !== "unknown artist") {
        searchParams.set("artist_name", cleanArtist);
      }
      const sRes = await fetch(`https://lrclib.net/api/search?${searchParams.toString()}`, {
        headers: { "User-Agent": "DitsLys/1.0" },
        next: { revalidate: 3600 },
      });
      if (sRes.ok) {
        const arr = (await sRes.json()) as LrcCandidate[];
        if (Array.isArray(arr) && arr.length > 0) {
          let bestScore = 45; // Minimum threshold to prevent wrong-song lyrics
          for (const cand of arr) {
            const sc = scoreCandidate(cand, cleanTitle, cleanArtist, duration);
            if (sc > bestScore) {
              bestScore = sc;
              best = cand;
            }
          }
        }
      }
    }

    if (best) {
      const synced = best.syncedLyrics ? parseLrc(best.syncedLyrics) : [];
      return NextResponse.json<LyricsResponse>({
        synced,
        plain: best.plainLyrics || null,
        source: synced.length > 0 ? "lrclib-synced" : "lrclib-plain",
      });
    }

    // 3. Fallback to YouTube Music native lyrics for exact videoId
    if (videoId) {
      const ytmText = await getYtmLyrics(videoId);
      if (ytmText) {
        return NextResponse.json<LyricsResponse>({
          synced: [],
          plain: ytmText,
          source: "ytmusic",
        });
      }
    }

    return NextResponse.json<LyricsResponse>({ synced: [], plain: null, source: "none" });
  } catch {
    return NextResponse.json<LyricsResponse>({ synced: [], plain: null, source: "error" });
  }
}
