import type { LyricLine, LyricWord } from "@/types/music";

/* Pure helpers for finding and parsing lyrics. Kept free of I/O so they can be tested. */

const TS = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
const WORD_TS = /<(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?>/g;

function toSec(m: string, s: string, frac?: string): number {
  return Number(m) * 60 + Number(s) + (frac ? Number(frac.padEnd(3, "0").slice(0, 3)) / 1000 : 0);
}

/**
 * LRC parser.
 * - lines with several timestamps ("[00:12.00][01:30.00] chorus") are repeated at each time
 * - empty timed lines are kept as instrumental gaps (text "")
 * - [offset:+/-ms] is applied
 * - enhanced LRC word timings (<00:12.34>word) are stripped from the text and kept in `words`
 */
export function parseLrc(lrc: string): LyricLine[] {
  let offsetSec = 0;
  const off = lrc.match(/\[offset:\s*([+-]?\d+)\s*\]/i);
  if (off) offsetSec = Number(off[1]) / 1000;

  const out: LyricLine[] = [];
  for (const raw of lrc.split(/\r?\n/)) {
    const stamps: number[] = [];
    TS.lastIndex = 0;
    let m: RegExpExecArray | null;
    let lastEnd = 0;
    while ((m = TS.exec(raw)) && m.index === lastEnd) {
      stamps.push(toSec(m[1], m[2], m[3]));
      lastEnd = TS.lastIndex;
    }
    if (stamps.length === 0) continue;
    let body = raw.slice(lastEnd);

    let words: LyricWord[] | undefined;
    if (WORD_TS.test(body)) {
      words = [];
      WORD_TS.lastIndex = 0;
      const parts = body.split(WORD_TS);
      // split() with 3 capture groups -> [text, m, s, frac, text, m, s, frac, text...]
      for (let i = 1; i + 3 < parts.length + 1; i += 4) {
        const text = (parts[i + 3] || "").replace(/\s+$/, " ");
        if (text.trim()) words.push({ timeSec: toSec(parts[i], parts[i + 1], parts[i + 2]) - offsetSec, text });
      }
      body = body.replace(WORD_TS, "");
      if (words.length === 0) words = undefined;
    }
    const text = body.replace(/\s+/g, " ").trim();
    for (const t of stamps) {
      const timeSec = Math.max(0, t - offsetSec);
      out.push(words && stamps.length === 1 ? { timeSec, text, words } : { timeSec, text });
    }
  }
  out.sort((a, b) => a.timeSec - b.timeSec);
  // Collapse consecutive gaps and drop a leading gap at 0s.
  return out.filter((l, i, arr) => l.text !== "" || (i > 0 && arr[i - 1].text !== ""));
}

export function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const NOISE =
  /\s*[([【]\s*(official|music|lyric|lyrics|audio|video|mv|m\/v|hd|4k|visualizer|vidio|klip|clip|video\s*lirik|lirik|full\s*song|explicit|remaster(ed)?(\s*\d{4})?|\d{4}\s*remaster(ed)?)[^)\]】]*[)\]】]/gi;

/** "Judul (Official Music Video) | Label" -> "Judul". Keeps version words (Live, Acoustic) out of the title. */
export function cleanTrackTitle(raw: string): string {
  return raw
    .replace(NOISE, "")
    .replace(/\s*[([](feat\.?|ft\.?|featuring|with)\s[^)\]]*[)\]]/gi, "")
    .replace(/\s+(feat\.?|ft\.?|featuring)\s+.+$/i, "")
    .replace(/\s*[|｜•]\s*.*$/, "") // "Judul | Official MV", "Judul • Album"
    .replace(/[“”"«»]/g, "")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Version words that mean a different recording than the studio one. */
export function versionTag(raw: string): string | null {
  const m = raw.match(/\b(live|acoustic|akustik|unplugged|piano version|versi\s+\w+|remix|cover)\b/i);
  return m ? m[1].toLowerCase() : null;
}

export function cleanArtist(raw: string): string {
  return raw
    .split(/\s*(?:,|&| x | feat\.?| ft\.?| dan )\s*/i)[0]
    .replace(/\s*-\s*topic$/i, "")
    .replace(/\s*(vevo|official|official channel)$/i, "")
    .trim();
}

/**
 * Video titles are often "Artist - Title (Official Video)". When the left part matches the
 * channel/artist, return the right part as the title.
 */
export function splitArtistTitle(title: string, artist: string): { title: string; artist: string } {
  const m = title.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (!m) return { title, artist };
  const left = normalize(m[1]);
  const a = normalize(artist);
  if (!a || left.includes(a) || a.includes(left) || wordOverlap(left, a) >= 0.5) {
    return { title: m[2], artist: artist || m[1] };
  }
  // "Title - Artist" (less common)
  const right = normalize(m[2]);
  if (a && (right.includes(a) || a.includes(right))) return { title: m[1], artist };
  return { title, artist };
}

export function isRemixOrMashup(title: string): boolean {
  return /\b(dj|remix|mashup|megamix|full\s*album|speed\s*up|sped\s*up|slowed|reverb|nightcore|koplo|breakbeat|jedag\s*jedug|8d)\b/i.test(
    title
  );
}

export function wordOverlap(a: string, b: string): number {
  const wa = new Set(normalize(a).split(" ").filter((w) => w.length > 1));
  const wb = new Set(normalize(b).split(" ").filter((w) => w.length > 1));
  if (wa.size === 0 || wb.size === 0) return 0;
  let common = 0;
  for (const w of wa) if (wb.has(w)) common += 1;
  return common / Math.max(wa.size, wb.size);
}

export interface LrcCandidate {
  trackName?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
  instrumental?: boolean;
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
}

export type Scored = { score: number; durationOk: boolean };

/**
 * Score how well an LRCLIB entry matches the playing track. `score < 0` = wrong song.
 * `durationOk` = the recording lengths match closely enough for synced timestamps to line up.
 */
export function scoreCandidate(cand: LrcCandidate, title: string, artist: string, targetDuration: number, version: string | null): Scored {
  if (!cand.syncedLyrics && !cand.plainLyrics) return { score: -1, durationOk: false };
  if (cand.instrumental) return { score: -1, durationOk: false };
  const candTitle = cleanTrackTitle(cand.trackName || "");
  const nt = normalize(title);
  const nc = normalize(candTitle);
  const titleSim = wordOverlap(title, candTitle);
  const exactTitle = nt === nc || (nt.length > 3 && (nc.includes(nt) || nt.includes(nc)));
  if (titleSim < 0.6 && !exactTitle) return { score: -1, durationOk: false };

  const diff =
    targetDuration > 0 && typeof cand.duration === "number" && cand.duration > 0 ? Math.abs(cand.duration - targetDuration) : null;

  let artistScore = 0;
  if (artist) {
    const na = normalize(artist);
    const nca = normalize(cand.artistName || "");
    const artistMatch = wordOverlap(artist, cand.artistName || "") >= 0.4 || (na.length > 2 && (nca.includes(na) || na.includes(nca)));
    // Same title by another artist is a different song (the classic "wrong lyrics" bug).
    // Only accept it when the recording length matches to the second: channel names on
    // YouTube don't always equal the artist name.
    if (!artistMatch && !(exactTitle && diff !== null && diff <= 2)) return { score: -1, durationOk: false };
    artistScore = artistMatch ? 40 : -15;
  }

  // A live/acoustic recording needs the matching version's lyrics timing.
  const candVersion = versionTag(cand.trackName || "") || versionTag(cand.albumName || "");
  const versionScore = version === candVersion ? 10 : version || candVersion ? -25 : 0;

  let durationScore = 0;
  let durationOk = targetDuration <= 0; // unknown length: trust the best match
  if (diff !== null) {
    durationOk = diff <= 6;
    if (diff <= 2) durationScore = 40;
    else if (diff <= 6) durationScore = 25;
    else if (diff <= 15) durationScore = 0;
    else durationScore = -30;
  }

  const syncedBonus = cand.syncedLyrics ? 15 : 0;
  return {
    score: titleSim * 50 + (exactTitle ? 25 : 0) + artistScore + versionScore + durationScore + syncedBonus,
    durationOk,
  };
}
