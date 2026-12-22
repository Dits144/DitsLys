import { NextRequest, NextResponse } from "next/server";
import { audiusRawId, isAudius, toAudiusId } from "@/lib/source";
import type { Shelf, Track } from "@/types/music";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const API = "https://api.audius.co/v1";

interface AudiusTrack {
  id: string;
  title: string;
  duration?: number;
  genre?: string;
  artwork?: Record<string, unknown> | null;
  user?: { name?: string };
  is_streamable?: boolean;
  is_stream_gated?: boolean;
  is_delete?: boolean;
  is_unlisted?: boolean;
  parental_warning_type?: string | null;
}

async function audius<T>(path: string, params: Record<string, string> = {}, revalidate = 600): Promise<T> {
  const qs = new URLSearchParams(params).toString();
  const res = await fetch(`${API}/${path}${qs ? `?${qs}` : ""}`, {
    next: { revalidate },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Audius ${res.status}`);
  return ((await res.json()) as { data: T }).data;
}

/** Artwork lives on many volunteer servers and some are down; prefer one that has proven reliable. */
const ART_HOST = "https://v.monophonic.digital";

function artwork(art: AudiusTrack["artwork"]): string {
  const src = art?.["480x480"] ?? art?.["150x150"];
  if (typeof src !== "string") return "/icon-192.png";
  const mirrors = Array.isArray(art?.mirrors) ? art.mirrors : [];
  return mirrors.includes(ART_HOST) ? ART_HOST + new URL(src).pathname : src;
}

/** Only tracks anyone may stream in full: no paid/gated, deleted or unlisted ones. */
function toTracks(list: AudiusTrack[] | null | undefined): Track[] {
  const seen = new Set<string>();
  const out: Track[] = [];
  for (const t of list || []) {
    if (!t?.id || !t.title || seen.has(t.id)) continue;
    if (t.is_streamable === false || t.is_stream_gated || t.is_delete || t.is_unlisted) continue;
    seen.add(t.id);
    out.push({
      id: toAudiusId(t.id),
      title: t.title.trim(),
      artist: t.user?.name?.trim() || "Artis Audius",
      durationSec: t.duration || undefined,
      thumbnail: artwork(t.artwork),
      isExplicit: t.parental_warning_type === "Explicit" || undefined,
    });
  }
  return out;
}

function reply(tracks: Track[], title: string) {
  const shelves: Shelf[] = tracks.length
    ? [
        {
          title,
          items: tracks.map((t) => ({ type: "song", id: t.id, title: t.title, subtitle: t.artist, thumbnail: t.thumbnail })),
        },
      ]
    : [];
  return NextResponse.json(
    { tracks, shelves },
    { headers: { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=3600" } }
  );
}

/**
 * GET /api/audius
 *   ?mode=trending[&genre=Lo-Fi]   ?mode=search&q=…
 *   ?mode=related&id=au_…          ?mode=track&id=au_…
 */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const mode = p.get("mode") || "trending";
  const genre = p.get("genre")?.trim() || "";
  const id = p.get("id")?.trim() || "";
  const needsId = mode === "related" || mode === "track";
  if (needsId && (!isAudius(id) || !/^\w+$/.test(audiusRawId(id)))) {
    return NextResponse.json({ error: "Id lagu tidak valid" }, { status: 400 });
  }

  const trending = (g: string) =>
    audius<AudiusTrack[]>("tracks/trending", { limit: "50", time: g ? "month" : "week", ...(g ? { genre: g } : {}) });

  try {
    if (mode === "search") {
      const q = p.get("q")?.trim() || "";
      if (!q) return reply([], "Audius");
      return reply(toTracks(await audius<AudiusTrack[]>("tracks/search", { query: q, limit: "50" })), "Audius");
    }
    if (mode === "track") {
      return reply(toTracks([await audius<AudiusTrack>(`tracks/${audiusRawId(id)}`)]), "Audius");
    }
    if (mode === "related") {
      // Related lists can be short, so top up with the same genre to keep the radio going.
      const raw = audiusRawId(id);
      const [related, source] = await Promise.all([
        audius<AudiusTrack[]>(`tracks/${raw}/related`, { limit: "20" }).catch(() => []),
        audius<AudiusTrack>(`tracks/${raw}`).catch(() => null),
      ]);
      const more = await trending(source?.genre || "").catch(() => []);
      return reply(
        toTracks([...(related || []), ...(more || [])])
          .filter((t) => t.id !== id)
          .slice(0, 40),
        "Lagu serupa di Audius"
      );
    }
    return reply(toTracks(await trending(genre)), "Populer di Audius");
  } catch (err) {
    console.error("GET /api/audius error:", err);
    return NextResponse.json({ error: "Audius sedang tidak bisa dihubungi" }, { status: 502 });
  }
}
