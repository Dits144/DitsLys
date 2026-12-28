import type { PlayStats, Track } from "@/types/music";
import { isLocal } from "./localMusic";
import { cleanArtist } from "./music";

const KEY = "ditslys_dailymix_v1";
const MIXES = 4;

/** One song per favourite artist, rotating daily, to build each mix around. */
export function pickSeeds(stats: PlayStats, favorites: Track[], day: number): Track[] {
  const score = new Map<string, { track: Track; n: number }>();
  const add = (track: Track, n: number) => {
    if (isLocal(track.id)) return; // recommendations need a YouTube song
    const hit = score.get(track.id);
    if (hit) hit.n += n;
    else score.set(track.id, { track, n });
  };
  for (const { track, count } of Object.values(stats.trackCounts)) add(track, count);
  for (const t of favorites) add(t, 2);

  const artists = new Map<string, { n: number; songs: { track: Track; n: number }[] }>();
  for (const s of score.values()) {
    const name = cleanArtist(s.track.artist).toLowerCase();
    const a = artists.get(name) || { n: 0, songs: [] };
    a.n += s.n;
    a.songs.push(s);
    artists.set(name, a);
  }
  const top = [...artists.values()].sort((a, b) => b.n - a.n).slice(0, MIXES * 2);
  return Array.from({ length: Math.min(MIXES, top.length) }, (_, i) => {
    const songs = top[(day + i) % top.length].songs.sort((a, b) => b.n - a.n).slice(0, 5);
    return songs[day % songs.length].track;
  });
}

/** Today's mixes. Kept for the day, so they don't change while listening. */
export function dailySeeds(stats: PlayStats, favorites: Track[]): Track[] {
  const now = new Date();
  const day = Math.floor((now.getTime() - now.getTimezoneOffset() * 60_000) / 86_400_000);
  try {
    const saved: { day: number; seeds: Track[] } | null = JSON.parse(localStorage.getItem(KEY) || "null");
    if (saved?.day === day && saved.seeds?.length === MIXES) return saved.seeds;
  } catch {
    // unreadable: pick again
  }
  const seeds = pickSeeds(stats, favorites, day);
  try {
    localStorage.setItem(KEY, JSON.stringify({ day, seeds }));
  } catch {
    // storage full or blocked
  }
  return seeds;
}
