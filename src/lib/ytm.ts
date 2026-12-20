import { Innertube } from "youtubei.js";
import type { BrowseDetail, Shelf, ShelfItem, Track } from "@/types/music";

type GlobalWithYT = typeof globalThis & {
  __ditslysYT?: Promise<Innertube>;
};

export function getYT(): Promise<Innertube> {
  const g = globalThis as GlobalWithYT;
  if (!g.__ditslysYT) {
    g.__ditslysYT = Innertube.create({
      lang: "id",
      location: "ID",
      retrieve_player: false,
    }).catch((err) => {
      g.__ditslysYT = undefined;
      throw err;
    });
  }
  return g.__ditslysYT;
}

function proxyThumbUrl(url: string): string {
  try {
    const u = new URL(url);
    if (
      u.hostname === "yt3.googleusercontent.com" ||
      u.hostname === "lh3.googleusercontent.com" ||
      u.hostname === "yt3.ggpht.com"
    ) {
      return `/api/thumb?url=${encodeURIComponent(url)}`;
    }
  } catch {
    // ignore
  }
  return url;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function pickThumb(thumbnails: any, fallbackVideoId?: string): string {
  if (Array.isArray(thumbnails) && thumbnails.length > 0) {
    const sorted = [...thumbnails].sort((a, b) => (b?.width || 0) - (a?.width || 0));
    const url = sorted[0]?.url;
    if (typeof url === "string" && url.startsWith("http")) {
      return proxyThumbUrl(url);
    }
  }
  if (thumbnails?.contents && Array.isArray(thumbnails.contents)) {
    return pickThumb(thumbnails.contents, fallbackVideoId);
  }
  if (fallbackVideoId) {
    return `https://i.ytimg.com/vi/${fallbackVideoId}/hqdefault.jpg`;
  }
  return "/icon-192.png";
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function textOf(node: any): string {
  if (!node) return "";
  if (typeof node === "string") return node;
  if (typeof node.toString === "function" && node.text === undefined && !Array.isArray(node.runs)) {
    const s = node.toString();
    if (s && s !== "[object Object]") return s;
  }
  if (typeof node.text === "string") return node.text;
  if (Array.isArray(node.runs)) {
    return node.runs.map((r: { text?: string }) => r?.text || "").join("");
  }
  return "";
}

export function parseDurationSec(text?: string): number | undefined {
  if (!text) return undefined;
  // YT Music with lang "id" formats durations as "3.08" instead of "3:08".
  const clean = text.trim();
  if (!/^\d{1,2}([:.]\d{2}){1,2}$/.test(clean)) return undefined;
  const parts = clean.split(/[:.]/).map(Number);
  if (parts.some(Number.isNaN)) return undefined;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return undefined;
}

function cleanArtistText(raw: string): string {
  if (!raw) return "";
  const parts = raw
    .split(/\s*[•·|]\s*/)
    .map((p) => p.trim())
    .filter((p) => {
      if (!p) return false;
      const low = p.toLowerCase();
      if (["song", "lagu", "video", "single", "album", "ep", "playlist", "artist", "artis", "podcast"].includes(low)) {
        return false;
      }
      if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(p)) return false;
      if (/^\d[\d.,]*\s*(k|m|b|rb|jt|miliar)?\s*(views|plays|ditonton|x diputar|subscribers|pelanggan)/i.test(p)) {
        return false;
      }
      if (/^(19|20)\d{2}$/.test(p)) return false;
      return true;
    });
  return parts.join(", ");
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mapItemToShelfItem(item: any): ShelfItem | null {
  if (!item) return null;
  const itemType = String(item.item_type || item.type || "").toLowerCase();
  const title = textOf(item.title) || textOf(item.name);
  if (!title) return null;

  const videoId: string | undefined = item.id && !String(item.id).startsWith("UC") && !String(item.id).startsWith("MPRE") && !String(item.id).startsWith("VL")
    ? item.id
    : item.video_id ||
      item.overlay?.content?.endpoint?.payload?.videoId ||
      item.endpoint?.payload?.videoId ||
      item.on_tap?.payload?.videoId ||
      item.title?.runs?.[0]?.endpoint?.payload?.videoId;

  const browseId: string | undefined =
    item.browse_id ||
    item.endpoint?.payload?.browseId ||
    item.on_tap?.payload?.browseId ||
    item.title?.runs?.[0]?.endpoint?.payload?.browseId ||
    (typeof item.id === "string" && (item.id.startsWith("UC") || item.id.startsWith("MPRE") || item.id.startsWith("VL") || item.id.startsWith("FEmusic")) ? item.id : undefined);

  const rawArtist = Array.isArray(item.artists) && item.artists.length > 0
    ? item.artists.map((a: { name?: string }) => a?.name).filter(Boolean).join(", ")
    : textOf(item.author) || textOf(item.subtitle) || textOf(item.flex_columns?.[1]?.title) || "";

  const artistName = cleanArtistText(rawArtist) || rawArtist;

  const artistId = Array.isArray(item.artists) && item.artists[0]?.channel_id
    ? item.artists[0].channel_id
    : item.author?.channel_id;

  const durationText = textOf(item.duration?.text || item.duration) || undefined;

  if (itemType === "artist" || (browseId && browseId.startsWith("UC") && !videoId)) {
    return {
      type: "artist",
      id: browseId || item.id,
      title,
      subtitle: artistName || "Artist",
      thumbnail: pickThumb(item.thumbnails || item.thumbnail),
    };
  }

  if (itemType === "album" || (browseId && browseId.startsWith("MPRE"))) {
    return {
      type: "album",
      id: browseId || item.id,
      title,
      subtitle: artistName || "Album",
      thumbnail: pickThumb(item.thumbnails || item.thumbnail),
      artistId,
    };
  }

  if (itemType === "playlist" || (browseId && (browseId.startsWith("VL") || browseId.startsWith("PL") || browseId.startsWith("RD")))) {
    return {
      type: "playlist",
      id: browseId || item.id,
      title,
      subtitle: artistName || "Playlist",
      thumbnail: pickThumb(item.thumbnails || item.thumbnail),
    };
  }

  if (videoId) {
    return {
      type: itemType === "video" ? "video" : "song",
      id: videoId,
      title,
      subtitle: artistName || "Unknown Artist",
      thumbnail: pickThumb(item.thumbnails || item.thumbnail, videoId),
      artistId,
      durationText,
    };
  }

  if (browseId) {
    return {
      type: "playlist",
      id: browseId,
      title,
      subtitle: artistName || "Collection",
      thumbnail: pickThumb(item.thumbnails || item.thumbnail),
    };
  }

  return null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mapItemToTrack(item: any): Track | null {
  const mapped = mapItemToShelfItem(item);
  if (!mapped || (mapped.type !== "song" && mapped.type !== "video")) return null;
  return {
    id: mapped.id,
    title: mapped.title,
    artist: mapped.subtitle,
    artistId: mapped.artistId,
    durationText: mapped.durationText,
    durationSec: parseDurationSec(mapped.durationText),
    thumbnail: mapped.thumbnail,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function extractShelves(sections: any[] | undefined): Shelf[] {
  if (!Array.isArray(sections)) return [];
  const shelves: Shelf[] = [];

  for (const sec of sections) {
    if (!sec) continue;
    const title = textOf(sec.header?.title) || textOf(sec.title) || "Recommended";
    const rawItems = sec.contents || sec.items || [];
    if (!Array.isArray(rawItems) || rawItems.length === 0) continue;

    const items: ShelfItem[] = [];
    for (const raw of rawItems) {
      const m = mapItemToShelfItem(raw);
      if (m) items.push(m);
    }
    if (items.length > 0) {
      shelves.push({ title, items });
    }
  }
  return shelves;
}

export async function getHomeShelves(): Promise<Shelf[]> {
  const yt = await getYT();
  const home = await yt.music.getHomeFeed();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return extractShelves((home as any).sections);
}

export async function getChartsShelves(): Promise<Shelf[]> {
  const yt = await getYT();
  try {
    const explore = await yt.music.getExplore();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const shelves = extractShelves((explore as any).sections);
    if (shelves.length > 0) return shelves;
  } catch {
    // fallback below
  }
  // Fallback: search top charts playlists
  const res = await yt.music.search("Top 100 Indonesia Music", { type: "playlist" });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const shelves = extractShelves((res as any).results ? [{ title: "Charts", contents: (res as any).results }] : []);
  return shelves;
}

export async function searchMusic(query: string, filter?: string): Promise<Shelf[]> {
  const yt = await getYT();
  const validTypes = ["song", "video", "album", "playlist", "artist"] as const;
  type FilterType = (typeof validTypes)[number];
  const typeArg = validTypes.includes(filter as FilterType) ? (filter as FilterType) : undefined;

  const res = await yt.music.search(query, typeArg ? { type: typeArg } : undefined);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const anyRes = res as any;

  const shelves: Shelf[] = [];
  const rawList: any[] = Array.isArray(anyRes.contents)
    ? anyRes.contents
    : Array.isArray(anyRes.results)
      ? anyRes.results
      : [];

  if (rawList.length > 0) {
    const looseItems: ShelfItem[] = [];

    for (const node of rawList) {
      if (!node) continue;
      if (node.type === "MusicCardShelf") {
        const topItem = mapItemToShelfItem(node);
        if (topItem) {
          shelves.push({ title: "Top Result", items: [topItem] });
        }
        if (Array.isArray(node.contents)) {
          for (const sub of node.contents) {
            const m = mapItemToShelfItem(sub);
            if (m) looseItems.push(m);
          }
        }
      } else if (node.type === "ItemSection" && Array.isArray(node.contents)) {
        for (const sub of node.contents) {
          const m = mapItemToShelfItem(sub);
          if (m) looseItems.push(m);
        }
      } else if (Array.isArray(node.contents)) {
        shelves.push(...extractShelves([node]));
      } else {
        const m = mapItemToShelfItem(node);
        if (m) looseItems.push(m);
      }
    }

    if (looseItems.length > 0) {
      shelves.push({ title: "Results", items: looseItems });
    }
  }

  if (shelves.length === 0 && anyRes.songs?.contents) {
    shelves.push(
      ...extractShelves(
        [anyRes.songs, anyRes.videos, anyRes.albums, anyRes.artists, anyRes.playlists].filter(Boolean)
      )
    );
  }
  return shelves;
}

export async function getSearchSuggestions(query: string): Promise<string[]> {
  const yt = await getYT();
  const suggestions = await yt.music.getSearchSuggestions(query);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const list: string[] = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for (const sec of (suggestions as any) || []) {
    const items = sec?.contents || [sec];
    for (const item of items) {
      const t = textOf(item?.suggestion) || textOf(item?.title) || textOf(item);
      if (t && !list.includes(t)) list.push(t);
    }
  }
  return list.slice(0, 8);
}

export async function getUpNextTracks(videoId: string): Promise<Track[]> {
  const yt = await getYT();
  const upNext = await yt.music.getUpNext(videoId, true);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const contents = (upNext as any)?.contents || [];
  const tracks: Track[] = [];
  for (const item of contents) {
    const t = mapItemToTrack(item);
    if (t && t.id !== videoId) tracks.push(t);
  }
  return tracks.slice(0, 30);
}

export async function getYtmLyrics(videoId: string): Promise<string | null> {
  if (!videoId) return null;
  try {
    const yt = await getYT();
    const nextRaw = await yt.actions.execute("/next", { videoId, client: "YTMUSIC" });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const tabs = (nextRaw as any)?.data?.contents?.singleColumnMusicWatchNextResultsRenderer?.tabbedRenderer?.watchNextTabbedResultsRenderer?.tabs || [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const lyrTab = tabs.find((t: any) =>
      String(t?.tabRenderer?.endpoint?.browseEndpoint?.browseId || "").startsWith("MPLY")
    );
    const mplyId = lyrTab?.tabRenderer?.endpoint?.browseEndpoint?.browseId;
    if (!mplyId) return null;

    const br = await yt.actions.execute("/browse", { browseId: mplyId, client: "YTMUSIC" });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const runs = (br as any)?.data?.contents?.sectionListRenderer?.contents?.[0]?.musicDescriptionShelfRenderer?.description?.runs;
    if (!Array.isArray(runs)) return null;
    const text = runs.map((r: { text?: string }) => r?.text || "").join("").trim();
    return text.length > 10 ? text : null;
  } catch {
    return null;
  }
}

export async function getRelatedShelves(videoId: string): Promise<Shelf[]> {
  const yt = await getYT();
  try {
    const nextRaw = await yt.actions.execute("/next", { videoId, client: "YTMUSIC" });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const tabs = (nextRaw as any)?.data?.contents?.singleColumnMusicWatchNextResultsRenderer?.tabbedRenderer?.watchNextTabbedResultsRenderer?.tabs || [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const relTab = tabs.find((t: any) =>
      String(t?.tabRenderer?.endpoint?.browseEndpoint?.browseId || "").startsWith("MPTR")
    );
    const relId = relTab?.tabRenderer?.endpoint?.browseEndpoint?.browseId;
    if (relId) {
      const related = await yt.music.getRelated(relId);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const shelves = extractShelves((related as any)?.sections || (related as any)?.contents);
      if (shelves.length > 0) return shelves;
    }
  } catch {
    // fallback below
  }

  // Fallback: build Related shelves from Up Next + matching playlists
  const shelves: Shelf[] = [];
  try {
    const upNext = await getUpNextTracks(videoId);
    if (upNext.length > 0) {
      shelves.push({
        title: "Rekomendasi Lagu",
        items: upNext.slice(0, 12).map((t) => ({
          type: "song",
          id: t.id,
          title: t.title,
          subtitle: t.artist,
          thumbnail: t.thumbnail,
          artistId: t.artistId,
          durationText: t.durationText,
        })),
      });
      const seedArtist = upNext[0]?.artist;
      if (seedArtist && seedArtist !== "Unknown Artist") {
        const plShelves = await searchMusic(seedArtist, "playlist");
        if (plShelves.length > 0) {
          shelves.push({
            title: `Playlist Terkait · ${seedArtist}`,
            items: plShelves[0].items.slice(0, 10),
          });
        }
      }
    }
  } catch {
    // ignore
  }
  return shelves;
}

export async function browseEntity(id: string): Promise<BrowseDetail> {
  const yt = await getYT();

  if (id.startsWith("UC")) {
    const artist = await yt.music.getArtist(id);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const a = artist as any;
    const tracks: Track[] = [];
    if (Array.isArray(a.top_songs?.contents)) {
      for (const item of a.top_songs.contents) {
        const t = mapItemToTrack(item);
        if (t) tracks.push(t);
      }
    }
    // In youtubei.js v13+, top songs often live in the first MusicShelf section
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const remainingSections: any[] = [];
    if (Array.isArray(a.sections)) {
      for (const sec of a.sections) {
        if (tracks.length === 0 && sec?.type === "MusicShelf" && Array.isArray(sec.contents)) {
          for (const item of sec.contents) {
            const t = mapItemToTrack(item);
            if (t) tracks.push(t);
          }
        } else {
          remainingSections.push(sec);
        }
      }
    }
    return {
      type: "artist",
      id,
      title: textOf(a.header?.title) || "Artist",
      subtitle: textOf(a.header?.subscription_button?.subscribe_count) || "Artist",
      description: textOf(a.header?.description),
      thumbnail: pickThumb(a.header?.thumbnail || a.header?.thumbnails),
      tracks,
      shelves: extractShelves(remainingSections),
    };
  }

  if (id.startsWith("MPRE")) {
    const album = await yt.music.getAlbum(id);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const al = album as any;
    const albumThumb = pickThumb(al.header?.thumbnail || al.header?.thumbnails);
    const albumArtist = textOf(al.header?.subtitle);
    // The header subtitle is "Single • 2026"; the artist name lives in strapline_text_one.
    const artistName = textOf(al.header?.strapline_text_one) || albumArtist.split(/\s[•·]\s/).find((p: string) => !/^(album|single|ep|\d{4})$/i.test(p.trim())) || "";
    const artistIdFromHeader: string | undefined =
      al.header?.strapline_text_one?.runs?.[0]?.endpoint?.payload?.browseId || undefined;
    const tracks: Track[] = [];
    for (const item of al.contents || []) {
      const t = mapItemToTrack(item);
      if (t) {
        if (!t.thumbnail || t.thumbnail === "/icon-192.png") t.thumbnail = albumThumb;
        if (!t.artist || t.artist === "Unknown Artist" || t.artist === "N/A") t.artist = artistName || "Artis tidak diketahui";
        if (!t.artistId && artistIdFromHeader) t.artistId = artistIdFromHeader;
        tracks.push(t);
      }
    }
    return {
      type: "album",
      id,
      title: textOf(al.header?.title) || "Album",
      subtitle: [artistName, albumArtist].filter(Boolean).join(" • ") || "Album",
      description: textOf(al.header?.description),
      thumbnail: albumThumb,
      tracks,
      shelves: extractShelves(al.sections),
    };
  }

  const playlistId = id.startsWith("VL") ? id.slice(2) : id;
  const playlist = await yt.music.getPlaylist(playlistId);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pl = playlist as any;
  const tracks: Track[] = [];
  for (const item of pl.items || pl.contents || []) {
    const t = mapItemToTrack(item);
    if (t) tracks.push(t);
  }
  return {
    type: "playlist",
    id,
    title: textOf(pl.header?.title) || "Playlist",
    subtitle: textOf(pl.header?.subtitle) || `${tracks.length} songs`,
    description: textOf(pl.header?.description),
    thumbnail: pickThumb(pl.header?.thumbnail || pl.header?.thumbnails, tracks[0]?.id),
    tracks,
    shelves: [],
  };
}
