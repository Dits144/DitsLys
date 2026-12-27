import type { LocalPlaylist, PlayStats, Track } from "@/types/music";

const KEYS = {
  favorites: "ditslys_fav_v1",
  playlists: "ditslys_pls_v1",
  saved: "ditslys_sav_v1",
  history: "ditslys_hist_v1",
  stats: "ditslys_stats_v1",
  recentSearch: "ditslys_srec_v1",
  theme: "ditslys_theme_v1",
  autoplay: "ditslys_autoplay_v1",
  sponsorBlock: "ditslys_sb_v1",
  karaoke: "ditslys_karaoke_v1",
  hqMode: "ditslys_hq_v1",
  volume: "ditslys_volume_v1",
  ui: "ditslys_ui_v1",
  lyricOffsets: "ditslys_lyric_offsets_v1",
};

export interface UiPrefs {
  sidebarCollapsed: boolean;
  rightPanelOpen: boolean;
  libraryView: "list" | "grid";
  librarySort: "recent" | "alpha";
  /** In-app Dynamic Island on phones. */
  island: boolean;
}

const DEFAULT_UI: UiPrefs = {
  sidebarCollapsed: false,
  rightPanelOpen: false,
  libraryView: "list",
  librarySort: "recent",
  island: true,
};

export interface SavedCollection {
  id: string;
  type: "artist" | "album" | "playlist";
  title: string;
  subtitle: string;
  thumbnail: string;
  savedAt: number;
}

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, val: unknown): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // ignore quota errors
  }
}

export const storage = {
  getFavorites: (): Track[] => readJson<Track[]>(KEYS.favorites, []),
  setFavorites: (tracks: Track[]) => writeJson(KEYS.favorites, tracks),

  getPlaylists: (): LocalPlaylist[] => readJson<LocalPlaylist[]>(KEYS.playlists, []),
  setPlaylists: (pls: LocalPlaylist[]) => writeJson(KEYS.playlists, pls),

  getSaved: (): SavedCollection[] => readJson<SavedCollection[]>(KEYS.saved, []),
  setSaved: (items: SavedCollection[]) => writeJson(KEYS.saved, items),

  getHistory: (): Track[] => readJson<Track[]>(KEYS.history, []),
  pushHistory: (track: Track) => {
    const prev = readJson<Track[]>(KEYS.history, []).filter((t) => t.id !== track.id);
    const next = [track, ...prev].slice(0, 60);
    writeJson(KEYS.history, next);
    return next;
  },

  removeFromHistory: (id: string) => {
    const next = readJson<Track[]>(KEYS.history, []).filter((t) => t.id !== id);
    writeJson(KEYS.history, next);
    return next;
  },

  getStats: (): PlayStats =>
    readJson<PlayStats>(KEYS.stats, {
      totalPlays: 0,
      minutesListened: 0,
      trackCounts: {},
      artistCounts: {},
    }),

  recordPlay: (track: Track) => {
    const stats = storage.getStats();
    stats.totalPlays += 1;
    const prevTrack = stats.trackCounts[track.id];
    stats.trackCounts[track.id] = { track, count: (prevTrack?.count || 0) + 1 };

    const artistKey = track.artist || "Unknown Artist";
    const prevArtist = stats.artistCounts[artistKey];
    stats.artistCounts[artistKey] = {
      name: artistKey,
      id: track.artistId,
      count: (prevArtist?.count || 0) + 1,
    };
    writeJson(KEYS.stats, stats);
    return stats;
  },

  removeFromStats: (id: string) => {
    const stats = storage.getStats();
    if (!stats.trackCounts[id]) return;
    delete stats.trackCounts[id];
    writeJson(KEYS.stats, stats);
  },

  addListeningSeconds: (sec: number) => {
    if (sec <= 0) return;
    const stats = storage.getStats();
    stats.minutesListened = Math.round((stats.minutesListened + sec / 60) * 10) / 10;
    writeJson(KEYS.stats, stats);
  },

  getRecentSearches: (): string[] => readJson<string[]>(KEYS.recentSearch, []),
  pushRecentSearch: (q: string) => {
    const clean = q.trim();
    if (!clean) return [];
    const prev = readJson<string[]>(KEYS.recentSearch, []).filter((x) => x !== clean);
    const next = [clean, ...prev].slice(0, 10);
    writeJson(KEYS.recentSearch, next);
    return next;
  },
  clearRecentSearches: () => writeJson(KEYS.recentSearch, []),

  getTheme: (): "dark" | "light" =>
    typeof window !== "undefined" && localStorage.getItem(KEYS.theme) === "light" ? "light" : "dark",
  setTheme: (theme: "dark" | "light") => {
    if (typeof window === "undefined") return;
    localStorage.setItem(KEYS.theme, theme);
  },

  getBool: (key: "autoplay" | "sponsorBlock" | "karaoke" | "hqMode", def: boolean): boolean => {
    if (typeof window === "undefined") return def;
    const v = localStorage.getItem(KEYS[key]);
    return v === null ? def : v === "1";
  },
  setBool: (key: "autoplay" | "sponsorBlock" | "karaoke" | "hqMode", val: boolean) => {
    if (typeof window === "undefined") return;
    localStorage.setItem(KEYS[key], val ? "1" : "0");
  },

  getVolume: (): { volume: number; muted: boolean } => {
    const v = readJson<{ volume: number; muted: boolean }>(KEYS.volume, { volume: 100, muted: false });
    const vol = Number.isFinite(v.volume) ? Math.max(0, Math.min(100, v.volume)) : 100;
    return { volume: vol, muted: Boolean(v.muted) };
  },
  setVolume: (volume: number, muted: boolean) => writeJson(KEYS.volume, { volume, muted }),

  /** Per-track lyric sync correction (seconds). Karaoke sources use "<id>:k". */
  getLyricOffset: (key: string): number => {
    const map = readJson<Record<string, number>>(KEYS.lyricOffsets, {});
    const v = map[key];
    return typeof v === "number" && Number.isFinite(v) ? v : 0;
  },
  setLyricOffset: (key: string, value: number) => {
    const map = readJson<Record<string, number>>(KEYS.lyricOffsets, {});
    if (value === 0) delete map[key];
    else map[key] = value;
    const keys = Object.keys(map);
    if (keys.length > 400) for (const k of keys.slice(0, keys.length - 400)) delete map[k];
    writeJson(KEYS.lyricOffsets, map);
  },

  getUi: (): UiPrefs => ({ ...DEFAULT_UI, ...readJson<Partial<UiPrefs>>(KEYS.ui, {}) }),
  setUi: (prefs: UiPrefs) => writeJson(KEYS.ui, prefs),

  exportBackup: () => {
    return JSON.stringify(
      {
        app: "DitsLys",
        version: 1,
        exportedAt: new Date().toISOString(),
        favorites: storage.getFavorites(),
        playlists: storage.getPlaylists(),
        saved: storage.getSaved(),
        history: storage.getHistory(),
        stats: storage.getStats(),
      },
      null,
      2
    );
  },

  importBackup: (jsonStr: string): boolean => {
    try {
      const data = JSON.parse(jsonStr);
      if (Array.isArray(data.favorites)) storage.setFavorites(data.favorites);
      if (Array.isArray(data.playlists)) storage.setPlaylists(data.playlists);
      if (Array.isArray(data.saved)) storage.setSaved(data.saved);
      if (Array.isArray(data.history)) writeJson(KEYS.history, data.history);
      if (data.stats && typeof data.stats.totalPlays === "number") writeJson(KEYS.stats, data.stats);
      return true;
    } catch {
      return false;
    }
  },
};
