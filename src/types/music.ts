export interface Track {
  id: string; // YouTube videoId
  title: string;
  artist: string;
  artistId?: string;
  album?: string;
  albumId?: string;
  durationSec?: number;
  durationText?: string;
  thumbnail: string;
  isExplicit?: boolean;
}

export interface ShelfItem {
  type: "song" | "video" | "album" | "playlist" | "artist";
  id: string; // videoId for song/video, browseId for album/playlist/artist
  title: string;
  subtitle: string;
  thumbnail: string;
  artistId?: string;
  durationText?: string;
}

export interface Shelf {
  title: string;
  items: ShelfItem[];
}

export interface LyricWord {
  timeSec: number;
  text: string;
}

export interface LyricLine {
  timeSec: number;
  /** Empty string = instrumental gap (no one is singing). */
  text: string;
  /** Word timings when the source has them (enhanced LRC); used by karaoke mode. */
  words?: LyricWord[];
}

export interface LyricsResponse {
  synced: LyricLine[];
  plain: string | null;
  source: string;
  /** Set when lyrics were found but couldn't be time-synced to this recording. */
  note?: string;
}

export interface SponsorSegment {
  start: number;
  end: number;
  category: string;
}

export interface LocalPlaylist {
  id: string;
  name: string;
  createdAt: number;
  tracks: Track[];
}

export interface PlayStats {
  totalPlays: number;
  minutesListened: number;
  trackCounts: Record<string, { track: Track; count: number }>;
  artistCounts: Record<string, { name: string; id?: string; count: number }>;
}

export interface BrowseDetail {
  type: "artist" | "album" | "playlist";
  id: string;
  title: string;
  subtitle: string;
  description?: string;
  thumbnail: string;
  tracks: Track[];
  shelves: Shelf[];
}
