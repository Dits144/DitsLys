import type { ShelfItem, Track } from "@/types/music";

export function isPlayable(item: ShelfItem): boolean {
  return item.type === "song" || item.type === "video";
}

/** Only the artist, from subtitles such as "Lagu • Tulus • 4:10" or "Tulus, 25 jt x ditonton, 5.57". */
export function cleanArtist(subtitle: string): string {
  const parts = subtitle.split(/\s+[•·]\s+/);
  const name = parts.length > 1 && /^(lagu|song|video)$/i.test(parts[0].trim()) ? parts[1] : parts[0];
  return name.replace(/,\s*[\d.,]+\s*\S*\s*(x\s*)?(ditonton|diputar|views?|plays?)\b.*$/i, "").trim() || subtitle;
}

export function shelfItemToTrack(item: ShelfItem): Track {
  return {
    id: item.id,
    title: item.title,
    artist: cleanArtist(item.subtitle),
    artistId: item.artistId,
    thumbnail: item.thumbnail,
    durationText: item.durationText,
  };
}

export function shelfTracks(items: ShelfItem[]): Track[] {
  return items.filter(isPlayable).map(shelfItemToTrack);
}

export function shuffled<T>(list: T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const TYPE_LABEL: Record<ShelfItem["type"], string> = {
  song: "Lagu",
  video: "Video",
  album: "Album",
  playlist: "Playlist",
  artist: "Artis",
};

/** YT Music subtitles often start with the type ("Lagu • Artist"); avoid repeating it. */
export function cleanSubtitle(item: ShelfItem): string {
  const sub = item.subtitle || "";
  const parts = sub.split(/\s[•·]\s/);
  if (parts.length > 1 && /^(lagu|song|video|album|playlist|artis|artist|single|ep)$/i.test(parts[0].trim())) {
    return parts.slice(1).join(" • ");
  }
  return sub;
}

export function formatDuration(track: Track): string {
  if (track.durationText) return track.durationText.replace(/^(\d{1,2})\.(\d{2})(?:\.(\d{2}))?$/, (_, a, b, c) => (c ? `${a}:${b}:${c}` : `${a}:${b}`));
  if (track.durationSec && track.durationSec > 0) {
    const m = Math.floor(track.durationSec / 60);
    const s = Math.floor(track.durationSec % 60);
    return `${m}:${String(s).padStart(2, "0")}`;
  }
  return "";
}

export function totalDurationLabel(tracks: Track[]): string {
  let sec = 0;
  for (const t of tracks) {
    if (t.durationSec) sec += t.durationSec;
    else if (t.durationText && /^\d{1,2}([:.]\d{2}){1,2}$/.test(t.durationText.trim())) {
      const parts = t.durationText.trim().split(/[:.]/).map(Number);
      if (parts.every((n) => Number.isFinite(n))) sec += parts.reduce((acc, n) => acc * 60 + n, 0);
    }
  }
  if (sec <= 0) return "";
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  if (h > 0) return `${h} j ${m} mnt`;
  if (m > 0) return `${m} mnt`;
  return "";
}

export function greeting(date = new Date()): string {
  const h = date.getHours();
  if (h < 11) return "Selamat pagi";
  if (h < 15) return "Selamat siang";
  if (h < 19) return "Selamat sore";
  return "Selamat malam";
}
