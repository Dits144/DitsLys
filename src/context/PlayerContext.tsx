"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { AudioEngine } from "@/lib/audioEngine";
import { isKeptAlive, startKeepAlive, stopKeepAlive } from "@/lib/keepAlive";
import { endBackgroundLog, logBackground, readBackgroundLog, startBackgroundLog } from "@/lib/backgroundLog";
import {
  isLocal,
  loadLocalMusic,
  otherLocalTracks,
  removeLocalTrack,
  UNKNOWN_ARTIST,
  useLocalMusic,
  withLocalCovers,
} from "@/lib/localMusic";
import { storage, type SavedCollection } from "@/lib/storage";
import type {
  LocalPlaylist,
  LyricLine,
  SponsorSegment,
  Track,
} from "@/types/music";

type RepeatMode = "off" | "all" | "one";
export type NowPlayingTab = "song" | "lyrics" | "queue" | "related";

const BG_WAY_KEY = "ditslys_bgway_v1";

function readStored(key: string): string {
  try {
    return localStorage.getItem(key) || "";
  } catch {
    return "";
  }
}

interface YTPlayerInstance {
  loadVideoById: (id: string, startSeconds?: number) => void;
  setSize?: (width: number, height: number) => void;
  setPlaybackQualityRange?: (min: string, max: string) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  getCurrentTime: () => number;
  /** What the player last reported. getCurrentTime() keeps counting on its own while the state is "playing". */
  playerInfo?: { currentTime?: number };
  getDuration: () => number;
  setPlaybackRate: (rate: number) => void;
  setPlaybackQuality?: (suggestedQuality: string) => void;
  unMute?: () => void;
  setVolume?: (vol: number) => void;
  isMuted?: () => boolean;
  destroy: () => void;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        el: HTMLElement | string,
        opts: {
          height?: string | number;
          width?: string | number;
          videoId?: string;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: (e: { target: YTPlayerInstance }) => void;
            onStateChange?: (e: { data: number }) => void;
            onError?: (e: { data: number }) => void;
          };
        }
      ) => YTPlayerInstance;
      PlayerState?: {
        ENDED: number;
        PLAYING: number;
        PAUSED: number;
        BUFFERING: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

interface PlayerContextValue {
  currentTrack: Track | null;
  isPlaying: boolean;
  /** True while the listener wants music, even if the phone paused it on its own. */
  wantsPlay: () => boolean;
  isLoading: boolean;
  playbackNotice: string | null;
  volume: number;
  muted: boolean;
  queue: Track[];
  radioQueue: Track[];
  shuffle: boolean;
  repeat: RepeatMode;
  speed: number;
  autoplay: boolean;
  sponsorBlock: boolean;
  karaoke: boolean;
  hqMode: boolean;
  sleepMinutesLeft: number | null;
  lyrics: LyricLine[];
  plainLyrics: string | null;
  lyricsSource: string;
  /** Explains why lyrics are unsynced or may be slightly off. */
  lyricsNote: string | null;
  lyricsLoading: boolean;
  lyricOffset: number;
  islandToast: string | null;
  favorites: Track[];
  playlists: LocalPlaylist[];
  saved: SavedCollection[];
  history: Track[];
  theme: "dark" | "light";
  nowPlayingOpen: boolean;
  nowPlayingTab: NowPlayingTab;
  setNowPlayingOpen: (open: boolean) => void;
  setNowPlayingTab: (tab: NowPlayingTab) => void;
  openNowPlayingTab: (tab: NowPlayingTab) => void;
  playTrack: (track: Track, list?: Track[]) => void;
  togglePlay: () => void;
  /** Explicit intent, safe to repeat: used by the lock screen and the widget. */
  userPlay: () => void;
  /** While iOS has silently stopped the song, a pause tap restarts it instead, unless `final`. */
  userPause: (final?: boolean) => void;
  /** iPhone: what was tried when the song stayed silent after leaving the app; "" when all went well. */
  bgReport: string;
  closeBgReport: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  seekTo: (sec: number) => void;
  seekBy: (deltaSec: number) => void;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  addToQueue: (track: Track) => void;
  playNextInQueue: (track: Track) => void;
  removeFromQueue: (index: number) => void;
  moveQueueItem: (from: number, to: number) => void;
  clearQueue: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  cycleSpeed: () => void;
  toggleAutoplay: () => void;
  toggleSponsorBlock: () => void;
  toggleKaraoke: () => void;
  toggleHqMode: () => void;
  adjustLyricOffset: (delta: number) => void;
  resetLyricOffset: () => void;
  showIslandToast: (msg: string, ms?: number) => void;
  setSleepTimer: (minutes: number | null) => void;
  isFavorite: (id: string) => boolean;
  toggleFavorite: (track: Track) => void;
  createPlaylist: (name: string, initialTrack?: Track) => LocalPlaylist;
  renamePlaylist: (playlistId: string, name: string) => void;
  addTrackToPlaylist: (playlistId: string, track: Track) => void;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => void;
  movePlaylistTrack: (playlistId: string, from: number, to: number) => void;
  deletePlaylist: (playlistId: string) => void;
  isSaved: (id: string) => boolean;
  toggleSaved: (col: Omit<SavedCollection, "savedAt">) => void;
  toggleTheme: () => void;
  refreshLibrary: () => void;
  /** Delete one of the listener's own files, everywhere it is listed. */
  deleteLocalTrack: (id: string) => Promise<void>;
}

/* ------------------------------------------------------------------
 * Playback progress lives in a tiny external store instead of React
 * context state. Only components that render time (progress bars,
 * lyrics, timestamps) subscribe, so the rest of the app no longer
 * re-renders 10x per second while music plays.
 * ------------------------------------------------------------------ */
type Progress = { currentTime: number; duration: number };
let progressState: Progress = { currentTime: 0, duration: 0 };
const progressListeners = new Set<() => void>();
const SERVER_PROGRESS: Progress = { currentTime: 0, duration: 0 };

function setProgress(next: Partial<Progress>) {
  const merged = { ...progressState, ...next };
  if (merged.currentTime === progressState.currentTime && merged.duration === progressState.duration) return;
  progressState = merged;
  progressListeners.forEach((l) => l());
}

function subscribeProgress(cb: () => void) {
  progressListeners.add(cb);
  return () => {
    progressListeners.delete(cb);
  };
}

export function useProgress(): Progress {
  return useSyncExternalStore(
    subscribeProgress,
    () => progressState,
    () => SERVER_PROGRESS
  );
}

/** Subscribe with a selector so a component re-renders only when the derived value changes. */
export function useProgressSelector<T>(selector: (p: Progress) => T): T {
  return useSyncExternalStore(
    subscribeProgress,
    () => selector(progressState),
    () => selector(SERVER_PROGRESS)
  );
}

export function getProgressSnapshot(): Progress {
  return progressState;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

const SPEEDS = [1, 1.25, 1.5, 2, 0.5, 0.75];

/** iPhone / iPad, including iPads that report themselves as a Mac. */
export function isIOS(): boolean {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

/** iPhone: hold the hidden player at a real size and at 720p, YouTube Music's own audio quality. */
function applyIosQuality(p: YTPlayerInstance | null) {
  if (!p || !isIOS()) return;
  p.setSize?.(720, 720);
  p.setPlaybackQuality?.("hd720");
  p.setPlaybackQualityRange?.("hd720", "hd720");
}

function hashHue(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) % 360;
  }
  return Math.abs(h);
}

export function PlayerProvider({ children }: { children: React.ReactNode }) {
  /** The player in use for the current song: the YouTube iframe or the native audio element. */
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const playerReadyRef = useRef<boolean>(false);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const ytReadyRef = useRef<boolean>(false);
  const audioRef = useRef<AudioEngine | null>(null);
  const keepPlayingRef = useRef<() => void>(() => {});
  const [bgReport, setBgReport] = useState("");
  const closeBgReport = useCallback(() => setBgReport(""), []);
  /** iPhone: no restart attempts before this time, so they never cut into one already under way. */
  const checkAfterRef = useRef(0);
  /** iPhone: position at which the song was found silently stopped in the background. */
  const stalledAtRef = useRef<number | null>(null);
  /** An own file has played, so the system controls carry its settings. */
  const usedAudioRef = useRef(false);
  /** Own files that failed in a row; stops auto-skip from running through a whole queue. */
  const audioFailsRef = useRef(0);
  const ytHostRef = useRef<HTMLDivElement | null>(null);
  const pendingTrackRef = useRef<Track | null>(null);
  const currentTrackRef = useRef<Track | null>(null);
  const triedIdsRef = useRef<string[]>([]);
  const fallbackQueueRef = useRef<string[]>([]);
  const lyricsFetchedDurRef = useRef<string>("");
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const segmentsRef = useRef<SponsorSegment[]>([]);
  const lastSkippedRef = useRef<number>(-1);
  const nextTrackRef = useRef<() => void>(() => {});
  /** What the listener asked for (true = play). Lets us tell a user pause from a system pause. */
  const wantPlayRef = useRef(false);

  const wantsPlay = useCallback(() => wantPlayRef.current, []);
  /** Background resume attempts since the app was hidden or the listener last pressed play. */
  const bgTriesRef = useRef(0);

  const [currentTrack, setCurrentTrack] = useState<Track | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [playbackNotice, setPlaybackNotice] = useState<string | null>(null);
  const [islandToast, setIslandToast] = useState<string | null>(null);
  const [volume, setVolumeState] = useState(100);
  const [muted, setMuted] = useState(false);
  const volumeRef = useRef({ volume: 100, muted: false });
  const speedRef = useRef(1);

  const [queue, setQueue] = useState<Track[]>([]);
  const [radioQueue, setRadioQueue] = useState<Track[]>([]);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>("off");
  const [speed, setSpeed] = useState(1);

  const [autoplay, setAutoplay] = useState(true);
  const [sponsorBlock, setSponsorBlock] = useState(true);
  const [karaoke, setKaraoke] = useState(false);
  const karaokeRef = useRef(false);
  const karaokeQueueRef = useRef<string[]>([]);
  useEffect(() => {
    karaokeRef.current = karaoke;
  }, [karaoke]);
  const [hqMode, setHqMode] = useState(false);
  const [sleepMinutesLeft, setSleepMinutesLeft] = useState<number | null>(null);

  const [lyrics, setLyrics] = useState<LyricLine[]>([]);
  const [plainLyrics, setPlainLyrics] = useState<string | null>(null);
  const [lyricsSource, setLyricsSource] = useState<string>("none");
  const [lyricsNote, setLyricsNote] = useState<string | null>(null);
  const [lyricsLoading, setLyricsLoading] = useState(false);
  const [lyricOffset, setLyricOffset] = useState(0);

  const local = useLocalMusic();
  const [rawFavorites, setFavorites] = useState<Track[]>([]);
  const [rawPlaylists, setPlaylists] = useState<LocalPlaylist[]>([]);
  const [saved, setSaved] = useState<SavedCollection[]>([]);
  const [rawHistory, setHistory] = useState<Track[]>([]);
  const favorites = useMemo(() => withLocalCovers(rawFavorites, local.tracks), [rawFavorites, local.tracks]);
  const history = useMemo(() => withLocalCovers(rawHistory, local.tracks), [rawHistory, local.tracks]);
  const playlists = useMemo(
    () => rawPlaylists.map((p) => ({ ...p, tracks: withLocalCovers(p.tracks, local.tracks) })),
    [rawPlaylists, local.tracks]
  );
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [nowPlayingOpen, setNowPlayingOpen] = useState(false);
  const [nowPlayingTab, setNowPlayingTab] = useState<NowPlayingTab>("song");

  const applyVolume = useCallback((p: YTPlayerInstance | null, byListener = false) => {
    if (!p) return;
    // iPhone: only touch YouTube's volume at startup and when the listener changes it. Sending it on
    // every start also hits songs resuming in the background, where Safari can stop them for it.
    if (isIOS() && !byListener && p !== audioRef.current) return;
    const { volume: v, muted: m } = volumeRef.current;
    if (m || v === 0) {
      p.setVolume?.(0);
    } else {
      // An unmute without a tap can make an iPhone stop the song.
      if (!isIOS() || p === audioRef.current) p.unMute?.();
      p.setVolume?.(v);
    }
  }, []);

  const refreshLibrary = useCallback(() => {
    setFavorites(storage.getFavorites());
    setPlaylists(storage.getPlaylists());
    setSaved(storage.getSaved());
    setHistory(storage.getHistory());
  }, []);

  // Init stored prefs & theme
  useEffect(() => {
    refreshLibrary();
    loadLocalMusic();
    setAutoplay(storage.getBool("autoplay", true));
    setSponsorBlock(storage.getBool("sponsorBlock", true));
    setKaraoke(storage.getBool("karaoke", false));
    setHqMode(storage.getBool("hqMode", false));
    const vol = storage.getVolume();
    volumeRef.current = vol;
    setVolumeState(vol.volume);
    setMuted(vol.muted);
    const savedTheme = storage.getTheme();
    setTheme(savedTheme);
    document.documentElement.setAttribute("data-theme", savedTheme);
  }, [refreshLibrary]);

  // Dynamic hue tinting from track title/id
  useEffect(() => {
    const hue = currentTrack ? hashHue(currentTrack.id + currentTrack.title) : 10;
    document.documentElement.style.setProperty("--tint-hue", String(hue));
    document.documentElement.style.setProperty(
      "--player-tint",
      `hsla(${hue}, 72%, 48%, 0.28)`
    );
  }, [currentTrack]);

  /** Point playerRef at the right player for this song and silence the other one. */
  const selectPlayer = useCallback((track: Track) => {
    const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (isLocal(track.id)) {
      if (!audioRef.current) {
        audioRef.current = new AudioEngine(
          (state) => {
            if (state === 1) {
              audioFailsRef.current = 0;
              setIsPlaying(true);
              setIsLoading(false);
              setPlaybackNotice(null);
            } else if (state === 2) {
              // Paused by the listener or the phone (a call, headphones unplugged): stay paused.
              wantPlayRef.current = false;
              setIsPlaying(false);
              setIsLoading(false);
            } else if (state === 3) {
              setIsLoading(true);
            } else if (state === 0) {
              setIsPlaying(false);
              wantPlayRef.current = false;
              nextTrackRef.current();
            }
          },
          () => {
            setIsLoading(false);
            setIsPlaying(false);
            audioFailsRef.current += 1;
            wantPlayRef.current = false;
            setPlaybackNotice("File lagu ini tidak ada di perangkat ini.");
            if (audioFailsRef.current <= 3) nextTrackRef.current();
          }
        );
      }
      pendingTrackRef.current = null;
      stopKeepAlive();
      if (ytReadyRef.current) ytPlayerRef.current?.pauseVideo();
      playerRef.current = audioRef.current;
      playerReadyRef.current = true;
      // iOS 16.4+: treat this as music, so it also plays with the silent switch on.
      if (session) session.type = "playback";
      usedAudioRef.current = true;
    } else {
      audioRef.current?.release();
      if (isIOS()) startKeepAlive();
      audioFailsRef.current = 0;
      playerRef.current = ytPlayerRef.current;
      playerReadyRef.current = ytReadyRef.current;
      if (session && usedAudioRef.current) session.type = "auto";
    }
  }, []);

  // Load YouTube IFrame API once
  useEffect(() => {
    if (typeof window === "undefined") return;

    const initPlayer = () => {
      if (ytPlayerRef.current || !ytHostRef.current || !window.YT?.Player) return;
      const active = () => !isLocal(currentTrackRef.current?.id);
      // iOS judges by size and position whether a video is real content. A small off-screen
      // frame is more likely to be stopped, so there it sits behind the app at full size.
      const ios = isIOS();
      if (ios) ytHostRef.current.parentElement?.classList.add("yt-host--ios");
      ytPlayerRef.current = new window.YT.Player(ytHostRef.current, {
        height: ios ? "720" : "240",
        width: ios ? "720" : "240",
        playerVars: {
          ...(ios ? { iv_load_policy: 3, vq: "hd720" } : { autoplay: 1 }),
          controls: 0,
          disablekb: 1,
          fs: 0,
          modestbranding: 1,
          playsinline: 1, // Crucial for iOS inline playback!
          rel: 0,
          origin: window.location.origin,
        },
        events: {
          onReady: (e) => {
            ytReadyRef.current = true;
            if (active()) {
              playerRef.current = ytPlayerRef.current;
              playerReadyRef.current = true;
            }
            // Let the embedded player autoplay the next song and keep playing in picture-in-picture
            try {
              const frame = (e.target as unknown as { getIframe?: () => HTMLIFrameElement }).getIframe?.();
              frame?.setAttribute("allow", "accelerometer; autoplay; clipboard-write; encrypted-media; fullscreen; gyroscope; picture-in-picture; web-share");
            } catch {
              // older API without getIframe
            }
            applyVolume(e.target, true);
            if (pendingTrackRef.current) {
              const target = pendingTrackRef.current;
              pendingTrackRef.current = null;
              e.target.loadVideoById(target.id);
              e.target.playVideo?.();
            }
          },
          onStateChange: (e) => {
            // 0=ENDED, 1=PLAYING, 2=PAUSED, 3=BUFFERING
            if (!active()) {
              if (e.data === 1) ytPlayerRef.current?.pauseVideo(); // was still loading when the song changed
              return;
            }
            logBackground(`YouTube: ${({ 0: "selesai", 1: "main", 2: "dijeda", 3: "memuat" } as Record<number, string>)[e.data] || e.data}`);
            if (e.data === 1) {
              applyVolume(playerRef.current);
              applyIosQuality(ytPlayerRef.current);
              setIsPlaying(true);
              setIsLoading(false);
              setPlaybackNotice(null);
              if (ios) startKeepAlive(); // YouTube starting pauses other audio, so start it again
            } else if (e.data === 2) {
              setIsPlaying(false);
              setIsLoading(false);
              // The phone paused it on leaving: ask again straight away, not at the next timer tick.
              if (document.hidden) window.setTimeout(() => keepPlayingRef.current(), 100);
            } else if (e.data === 3) {
              setIsLoading(true);
            } else if (e.data === 0) {
              setIsPlaying(false);
              wantPlayRef.current = false; // re-armed by startPlayback if something plays next
              nextTrackRef.current();
              if (ios) window.setTimeout(() => !wantPlayRef.current && stopKeepAlive(), 5000);
            }
          },
          onError: async () => {
            if (!active()) return;
            const track = currentTrackRef.current;
            const p = playerRef.current;
            if (!track || !p || !playerReadyRef.current) {
              setIsLoading(false);
              setIsPlaying(false);
              return;
            }

            // Karaoke source failed: try the next karaoke candidate, else go back to the original
            if (karaokeRef.current) {
              const nextKaraoke = karaokeQueueRef.current.shift();
              if (nextKaraoke) {
                p.loadVideoById(nextKaraoke);
                return;
              }
              karaokeRef.current = false;
              setKaraoke(false);
              storage.setBool("karaoke", false);
              setPlaybackNotice("Versi karaoke tidak bisa diputar, kembali ke lagu asli");
              p.loadVideoById(track.id);
              return;
            }

            // Try already-fetched fallback IDs first
            if (fallbackQueueRef.current.length > 0) {
              const nextId = fallbackQueueRef.current.shift()!;
              triedIdsRef.current.push(nextId);
              setPlaybackNotice("Beralih ke sumber audio alternatif...");
              applyVolume(p);
              p.loadVideoById(nextId);
              return;
            }

            // Otherwise query /api/fallback once (up to 4 tries total)
            if (triedIdsRef.current.length < 4) {
              setPlaybackNotice("Lagu dibatasi embed, mencari versi audio...");
              try {
                const params = new URLSearchParams({
                  title: track.title,
                  artist: track.artist,
                  exclude: triedIdsRef.current.join(","),
                });
                const res = await fetch(`/api/fallback?${params.toString()}`);
                const data = await res.json();
                const ids: string[] = Array.isArray(data.videoIds) ? data.videoIds : [];
                if (ids.length > 0 && currentTrackRef.current?.id === track.id) {
                  const [first, ...rest] = ids;
                  fallbackQueueRef.current = rest;
                  triedIdsRef.current.push(first);
                  applyVolume(p);
                  p.loadVideoById(first);
                  return;
                }
              } catch {
                // ignore
              }
            }

            setIsLoading(false);
            setIsPlaying(false);
            wantPlayRef.current = false;
            setPlaybackNotice("Sumber audio tidak tersedia untuk lagu ini.");
          },
        },
      });
    };

    const loadScript = () => {
      if (window.YT?.Player) {
        initPlayer();
        return;
      }
      window.onYouTubeIframeAPIReady = initPlayer;
      if (!document.querySelector('script[src*="youtube.com/iframe_api"]')) {
        const tag = document.createElement("script");
        tag.src = "https://www.youtube.com/iframe_api";
        tag.async = true;
        // Offline at startup: drop the failed tag so it can be retried when the network returns.
        tag.onerror = () => tag.remove();
        document.head.appendChild(tag);
      }
    };
    loadScript();
    const onOnline = () => {
      if (!ytPlayerRef.current) loadScript();
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("ditslys:online", onOnline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("ditslys:online", onOnline);
    };
  }, [applyVolume]);

  const showIslandToast = useCallback((msg: string, ms = 2400) => {
    setIslandToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setIslandToast(null), ms);
  }, []);

  const fetchLyricsForTrack = useCallback((track: Track, durSec?: number) => {
    setLyricsLoading(true);
    const lp = new URLSearchParams({
      videoId: isLocal(track.id) ? "" : track.id, // YouTube Music lyrics need a YouTube id
      title: track.title,
      artist: track.artist === UNKNOWN_ARTIST ? "" : track.artist,
    });
    const effectiveDur = durSec && durSec > 0 ? durSec : track.durationSec;
    if (effectiveDur && effectiveDur > 0) {
      lp.set("duration", String(Math.round(effectiveDur)));
    }
    fetch(`/api/lyrics?${lp.toString()}`)
      .then((r) => r.json())
      .then((d) => {
        if (currentTrackRef.current?.id !== track.id) return;
        setLyrics(Array.isArray(d.synced) ? d.synced : []);
        setPlainLyrics(d.plain || null);
        setLyricsSource(String(d.source || "none"));
        setLyricsNote(typeof d.note === "string" ? d.note : null);
      })
      .catch(() => {})
      .finally(() => {
        if (currentTrackRef.current?.id === track.id) setLyricsLoading(false);
      });
  }, []);

  // Poll playback progress at 100ms for crisp lyric sync + SponsorBlock + stats.
  // Writes go to the external progress store, not React state.
  useEffect(() => {
    if (!isPlaying) return;
    let tickCount = 0;
    let lastPositionSec = -1;
    const iv = setInterval(() => {
      const p = playerRef.current;
      if (!p) return;
      const t = p.getCurrentTime?.() || 0;
      const d = p.getDuration?.() || 0;
      setProgress(d > 0 ? { currentTime: t, duration: d } : { currentTime: t });
      if (d > 0) {
        const ct = currentTrackRef.current;
        // Use the real length to pick time-synced lyrics; never the karaoke upload's length.
        if (ct && !ct.durationSec && !karaokeRef.current && lyricsFetchedDurRef.current !== ct.id) {
          lyricsFetchedDurRef.current = ct.id;
          fetchLyricsForTrack(ct, d);
        }
        // Lock screen / Control Center progress, once per second
        const whole = Math.floor(t);
        // (iOS takes this from the YouTube player itself)
        if (whole !== lastPositionSec && "mediaSession" in navigator && navigator.mediaSession.setPositionState && (!isIOS() || isLocal(ct?.id))) {
          lastPositionSec = whole;
          try {
            navigator.mediaSession.setPositionState({
              duration: d,
              playbackRate: speedRef.current,
              position: Math.min(t, d),
            });
          } catch {
            // ignore invalid state
          }
        }
      }

      tickCount += 1;
      if (tickCount % 50 === 0) {
        storage.addListeningSeconds(5);
      }

      if (sponsorBlock && segmentsRef.current.length > 0) {
        for (const seg of segmentsRef.current) {
          if (t >= seg.start && t < seg.end - 0.5 && lastSkippedRef.current !== seg.start) {
            lastSkippedRef.current = seg.start;
            p.seekTo(seg.end, true);
            break;
          }
        }
      }
    }, 100);
    return () => clearInterval(iv);
  }, [fetchLyricsForTrack, isPlaying, sponsorBlock]);

  // Sleep Timer countdown
  useEffect(() => {
    if (sleepMinutesLeft === null) return;
    if (sleepMinutesLeft <= 0) {
      wantPlayRef.current = false;
      stopKeepAlive();
      playerRef.current?.pauseVideo();
      setIsPlaying(false);
      setSleepMinutesLeft(null);
      return;
    }
    const timer = setTimeout(() => {
      setSleepMinutesLeft((m) => (m !== null ? m - 1 : null));
    }, 60_000);
    return () => clearTimeout(timer);
  }, [sleepMinutesLeft]);

  const loadTrackMetadata = useCallback(
    async (track: Track) => {
      setLyrics([]);
      setPlainLyrics(null);
      setLyricsSource("none");
      setLyricsNote(null);
      setLyricOffset(storage.getLyricOffset(karaokeRef.current && !isLocal(track.id) ? `${track.id}:k` : track.id));
      lyricsFetchedDurRef.current = track.durationSec ? track.id : "";
      segmentsRef.current = [];
      lastSkippedRef.current = -1;

      // Fetch Lyrics (LRCLIB strict match + YT Music native fallback)
      fetchLyricsForTrack(track, track.durationSec);

      // Own files: no YouTube lookups; continue with the listener's other songs.
      if (isLocal(track.id)) {
        setRadioQueue(otherLocalTracks(track.id));
        return;
      }

      // Fetch SponsorBlock
      fetch(`/api/sponsorblock?videoId=${encodeURIComponent(track.id)}`)
        .then((r) => r.json())
        .then((d) => {
          if (currentTrackRef.current?.id !== track.id) return;
          segmentsRef.current = Array.isArray(d.segments) ? d.segments : [];
        })
        .catch(() => {});

      // Fetch Radio Up Next
      fetch(`/api/next?videoId=${encodeURIComponent(track.id)}`)
        .then((r) => r.json())
        .then((d) => {
          if (currentTrackRef.current?.id === track.id && Array.isArray(d.tracks)) setRadioQueue(d.tracks);
        })
        .catch(() => {});
    },
    [fetchLyricsForTrack]
  );

  // Karaoke: swap to a karaoke/instrumental upload of the same song (vocals can't be stripped
  // from the cross-origin YouTube iframe audio, so we switch the source instead).
  const loadKaraokeSource = useCallback(
    async (track: Track, startAt: number) => {
      const p = playerRef.current;
      if (!p || !playerReadyRef.current) return;
      setPlaybackNotice("Mencari versi karaoke...");
      try {
        const params = new URLSearchParams({ title: track.title, artist: track.artist });
        const dur = track.durationSec || progressState.duration;
        if (dur > 0) params.set("duration", String(Math.round(dur)));
        const res = await fetch(`/api/karaoke?${params.toString()}`);
        const data = await res.json();
        const ids: string[] = Array.isArray(data.videoIds) ? data.videoIds : [];
        if (currentTrackRef.current?.id !== track.id || !karaokeRef.current) return;
        if (ids.length > 0) {
          const [first, ...rest] = ids;
          karaokeQueueRef.current = rest;
          p.loadVideoById(first, Math.max(0, Math.floor(startAt)));
          p.playVideo?.();
          setPlaybackNotice(null);
          setLyricOffset(storage.getLyricOffset(`${track.id}:k`));
          showIslandToast("Audio tanpa vokal aktif");
          return;
        }
      } catch {
        // fall through
      }
      if (currentTrackRef.current?.id !== track.id) return;
      karaokeRef.current = false;
      setKaraoke(false);
      storage.setBool("karaoke", false);
      setPlaybackNotice(null);
      showIslandToast("Versi tanpa vokal tidak ditemukan untuk lagu ini");
    },
    [showIslandToast]
  );

  const startPlayback = useCallback(
    (track: Track) => {
      currentTrackRef.current = track;
      wantPlayRef.current = true;
      triedIdsRef.current = [track.id];
      fallbackQueueRef.current = [];
      setPlaybackNotice(null);
      selectPlayer(track);
      setCurrentTrack(track);
      setProgress({ currentTime: 0, duration: track.durationSec || 0 });
      setIsLoading(true);

      const nextHist = storage.pushHistory(track);
      setHistory(nextHist);
      storage.recordPlay(track);

      if (playerRef.current && playerReadyRef.current) {
        applyVolume(playerRef.current);
        if (karaokeRef.current && !isLocal(track.id)) {
          loadKaraokeSource(track, 0);
        } else {
          playerRef.current.loadVideoById(track.id);
          playerRef.current.playVideo?.();
          if (!isLocal(track.id)) applyIosQuality(playerRef.current);
        }
        playerRef.current.setPlaybackRate?.(speedRef.current);
      } else {
        pendingTrackRef.current = track;
      }

      loadTrackMetadata(track);
    },
    [applyVolume, loadKaraokeSource, loadTrackMetadata, selectPlayer]
  );

  const playTrack = useCallback(
    (track: Track, list?: Track[]) => {
      if (list && list.length > 0) {
        const idx = list.findIndex((t) => t.id === track.id);
        const upcoming = idx >= 0 ? list.slice(idx + 1) : list.filter((t) => t.id !== track.id);
        setQueue(upcoming);
      }
      startPlayback(track);
    },
    [startPlayback]
  );

  const userPlay = useCallback(() => {
    if (!currentTrackRef.current || !playerReadyRef.current) return;
    wantPlayRef.current = true;
    bgTriesRef.current = 0;
    checkAfterRef.current = Date.now() + 1500;
    if (isIOS() && !isLocal(currentTrackRef.current.id)) startKeepAlive();
    playerRef.current?.playVideo();
    // In the background the phone may refuse; let the player report the real state there.
    if (!document.hidden) setIsPlaying(true);
  }, []);

  const userPause = useCallback((final = false) => {
    const p = playerRef.current;
    const at = stalledAtRef.current;
    stalledAtRef.current = null; // a second tap always pauses
    if (!final && at !== null && document.hidden && wantPlayRef.current && p && Math.abs((p.playerInfo?.currentTime ?? at) - at) <= 0.2) {
      // The controls say "playing" but iOS has stopped the sound: this tap can start it again.
      logBackground("ketukan jeda saat lagu berhenti: diputar lagi");
      checkAfterRef.current = Date.now() + 1500;
      startKeepAlive();
      p.pauseVideo();
      p.playVideo();
      return;
    }
    wantPlayRef.current = false;
    stopKeepAlive();
    if (playerReadyRef.current) playerRef.current?.pauseVideo();
    setIsPlaying(false);
  }, []);

  const togglePlay = useCallback(() => {
    const p = playerRef.current;
    if (!p || !playerReadyRef.current || !currentTrack) return;
    if (isPlaying) {
      wantPlayRef.current = false;
      stopKeepAlive();
      p.pauseVideo();
      setIsPlaying(false);
    } else {
      wantPlayRef.current = true;
      if (isIOS() && !isLocal(currentTrack.id)) startKeepAlive();
      applyVolume(p);
      p.playVideo();
      setIsPlaying(true);
    }
  }, [applyVolume, currentTrack, isPlaying]);

  /* Background / reconnection behaviour.
   * - Some mobile browsers pause web audio when the app is hidden or the screen locks
   *   (iOS Home Screen apps always do). When the listener comes back and had not paused
   *   it themselves, playback resumes where it stopped.
   * - After a network drop, a track that failed or stalled is reloaded at the same position. */
  useEffect(() => {
    const resume = (reason: "visible" | "online") => {
      const p = playerRef.current;
      const track = currentTrackRef.current;
      if (!p || !playerReadyRef.current || !track || !wantPlayRef.current) return;
      const state = (p as unknown as { getPlayerState?: () => number }).getPlayerState?.();
      if (state === 1 || state === 0) return; // already playing, or the song ended
      if (isLocal(track.id) && (reason === "online" || state === 3)) return; // files don't need the network
      const at = progressState.currentTime;
      if (reason === "online" && (state === undefined || state === -1 || state === 5 || state === 3)) {
        setPlaybackNotice("Koneksi kembali, melanjutkan lagu…");
        p.loadVideoById(track.id, Math.max(0, Math.floor(at)));
      }
      applyVolume(p);
      p.playVideo();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") setTimeout(() => resume("visible"), 300);
    };
    const onOnline = () => {
      setPlaybackNotice((n) => (n && n.startsWith("Offline") ? null : n));
      setTimeout(() => resume("online"), 800);
    };
    const onOffline = () => {
      if (currentTrackRef.current && !isLocal(currentTrackRef.current.id)) setPlaybackNotice("Offline: lagu berlanjut saat koneksi kembali");
    };
    /* While the app is hidden (another app open, screen off, floating player showing),
     * some browsers pause the YouTube iframe on their own. If the listener did not pause
     * it, retry every 1.2 s, capped at 20 tries per hidden spell so a browser that blocks
     * background media is not hammered. Any deliberate pause clears wantPlayRef first. */
    let lastTime = 0;
    let bufferingChecks = 0;
    let leftAt = 0;
    let leftTime = 0;
    let lastTick = 0;
    /** Set while a song is being reloaded: its position passes through 0 without really playing. */
    let reloaded: { id: string; at: number } | null = null;
    /* iPhone: iOS stops the song on leaving while YouTube can go on reporting "playing". So look at
     * whether the song really moves, and if it does not, go through the ways to start it again.
     * Which one iOS accepts differs by version, so the one that worked is tried first next time. */
    const ways: [string, (p: YTPlayerInstance, id: string, at: number) => void][] = [
      ["putar", (p) => p.playVideo()],
      ["jeda lalu putar", (p) => {
        p.pauseVideo();
        window.setTimeout(() => wantPlayRef.current && playerRef.current === p && p.playVideo(), 150);
      }],
      ["geser lalu putar", (p, _id, at) => {
        p.seekTo(at, true);
        p.playVideo();
      }],
      ["muat ulang", (p, id, at) => {
        reloaded = { id, at };
        p.loadVideoById(id, at);
        p.playVideo();
      }],
      ["lepas penjaga lalu putar", (p) => {
        stopKeepAlive(); // last: with no sound left iOS may freeze the page here
        p.playVideo();
      }],
    ];
    let way = Number(readStored(BG_WAY_KEY)) || 0;
    let tried = -1;
    const keepPlayingIOS = (p: YTPlayerInstance, state: number | undefined) => {
      if (Date.now() < checkAfterRef.current) return;
      if (state === 1 && Date.now() - leftAt < 950) return; // YouTube reports its position too rarely to judge sooner
      const time = p.playerInfo?.currentTime ?? p.getCurrentTime();
      const id = currentTrackRef.current?.id || "";
      if (reloaded && reloaded.id !== id) reloaded = null;
      const moved = Math.abs(time - lastTime) > 0.2 && (!reloaded || time > reloaded.at + 0.2);
      lastTime = time;
      if (moved) {
        if (tried >= 0) {
          logBackground(`LAGU JALAN LAGI dengan cara: ${ways[tried][0]}`);
          way = tried;
          tried = -1;
          try {
            localStorage.setItem(BG_WAY_KEY, String(way));
          } catch {
            // storage full or blocked
          }
        }
        reloaded = null;
        stalledAtRef.current = null;
        bgTriesRef.current = 0;
        bufferingChecks = 0;
        return;
      }
      if (state === 3 && bufferingChecks++ < 4) return; // loading: give it about 5 s
      if (state === 0) return;
      stalledAtRef.current = time;
      if (bgTriesRef.current >= 20) return;
      bufferingChecks = 0;
      bgTriesRef.current++;
      tried = tried < 0 ? way : (tried + 1) % ways.length;
      logBackground(`diam di ${time.toFixed(1)} (status ${state}, penjaga ${isKeptAlive() ? "jalan" : "mati"}), coba: ${ways[tried][0]}`);
      const pause = tried === 3 ? 2500 : 900; // reloading takes longer
      checkAfterRef.current = Date.now() + pause;
      window.setTimeout(keepPlaying, pause + 50);
      startKeepAlive();
      ways[tried][1](p, id, reloaded?.at ?? time);
    };
    const keepPlaying = () => {
      if (!document.hidden) {
        bgTriesRef.current = 0;
        return;
      }
      if (lastTick && Date.now() - lastTick > 4000) logBackground(`halaman dibekukan ${Math.round((Date.now() - lastTick) / 1000)} detik`);
      lastTick = Date.now();
      const p = playerRef.current;
      if (!p || !playerReadyRef.current || !currentTrackRef.current || !wantPlayRef.current) return;
      if (isLocal(currentTrackRef.current.id)) return; // native audio keeps itself going
      const state = (p as unknown as { getPlayerState?: () => number }).getPlayerState?.();
      if (isIOS()) {
        keepPlayingIOS(p, state);
        return;
      }
      if (state === 1) {
        bgTriesRef.current = 0;
        return;
      }
      if (state === 0 || bgTriesRef.current >= 20) return; // ended: the queue logic takes over
      bgTriesRef.current++;
      logBackground(`coba putar (status ${state})`);
      try {
        p.playVideo();
      } catch {
        // player not ready
      }
    };
    keepPlayingRef.current = keepPlaying;
    const bgTimer = window.setInterval(keepPlaying, 1200);
    const onHidden = () => {
      if (!document.hidden) {
        const away = leftAt ? Date.now() - leftAt : 0;
        const id = currentTrackRef.current?.id;
        const time = playerRef.current?.playerInfo?.currentTime ?? 0;
        const silent = stalledAtRef.current !== null || Math.abs(time - leftTime) < 0.5;
        if (leftAt && lastTick && Date.now() - lastTick > 4000) logBackground(`halaman dibekukan ${Math.round((Date.now() - lastTick) / 1000)} detik`);
        endBackgroundLog("kembali ke aplikasi");
        leftAt = 0;
        if (isIOS() && id && !isLocal(id) && wantPlayRef.current && away > 4000 && silent) setBgReport(readBackgroundLog());
        return;
      }
      bgTriesRef.current = 0;
      tried = -1;
      reloaded = null;
      leftAt = 0;
      stalledAtRef.current = null;
      const track = currentTrackRef.current;
      if (!track || !wantPlayRef.current) return;
      const floating = Array.from(document.querySelectorAll("video")).some(
        (v) => (v as HTMLVideoElement & { webkitDisplayingFullscreen?: boolean }).webkitDisplayingFullscreen || document.pictureInPictureElement === v || (v as HTMLVideoElement & { webkitPresentationMode?: string }).webkitPresentationMode === "picture-in-picture"
      );
      const ios = /OS (\d+[_.]\d+)/.exec(navigator.userAgent)?.[1].replace("_", ".") || "-";
      startBackgroundLog(
        `keluar | widget ${floating ? "terbuka" : "TIDAK terbuka"} | ${
          window.matchMedia("(display-mode: standalone)").matches ? "ikon layar utama" : "tab browser"
        } | iOS ${ios} | ${isLocal(track.id) ? "Musik Saya" : "YouTube"} | penjaga ${isKeptAlive() ? "jalan" : "mati"} | versi ${process.env.NEXT_PUBLIC_APP_VERSION || "dev"}`
      );
      if (isIOS() && !isLocal(track.id)) {
        // Compare from here on; iOS pauses the song a moment after this event.
        lastTime = playerRef.current?.playerInfo?.currentTime ?? 0;
        leftTime = lastTime;
        leftAt = lastTick = Date.now();
        checkAfterRef.current = Date.now() + 450;
        startKeepAlive();
        for (const ms of [500, 1000]) window.setTimeout(keepPlaying, ms);
      } else keepPlaying(); // at once: the phone may freeze the page before the first tick
    };
    document.addEventListener("visibilitychange", onHidden);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onVisible);
    window.addEventListener("online", onOnline);
    window.addEventListener("ditslys:online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.clearInterval(bgTimer);
      document.removeEventListener("visibilitychange", onHidden);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onVisible);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("ditslys:online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [applyVolume]);

  const nextTrack = useCallback(() => {
    if (repeat === "one" && currentTrack && audioFailsRef.current === 0) {
      wantPlayRef.current = true;
      playerRef.current?.seekTo(0, true);
      playerRef.current?.playVideo();
      return;
    }

    if (queue.length > 0) {
      let nextIdx = 0;
      if (shuffle && queue.length > 1) {
        nextIdx = Math.floor(Math.random() * queue.length);
      }
      const next = queue[nextIdx];
      const remaining = queue.filter((_, i) => i !== nextIdx);
      if (repeat === "all" && currentTrack) {
        remaining.push(currentTrack);
      }
      setQueue(remaining);
      startPlayback(next);
      return;
    }

    if (autoplay && radioQueue.length > 0) {
      const [next, ...rest] = radioQueue;
      setRadioQueue(rest);
      startPlayback(next);
    }
  }, [autoplay, currentTrack, queue, radioQueue, repeat, shuffle, startPlayback]);

  useEffect(() => {
    nextTrackRef.current = nextTrack;
  }, [nextTrack]);

  const prevTrack = useCallback(() => {
    if (progressState.currentTime > 3) {
      playerRef.current?.seekTo(0, true);
      setProgress({ currentTime: 0 });
      return;
    }
    if (history.length > 1) {
      const prev = history[1];
      startPlayback(prev);
    } else {
      playerRef.current?.seekTo(0, true);
    }
  }, [history, startPlayback]);

  // System media controls: iOS Lock Screen, Control Center, and the real Dynamic Island
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator) || !currentTrack) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: currentTrack.title,
      artist: currentTrack.artist,
      album: currentTrack.album || "DitsLys",
      artwork: mediaArtwork(currentTrack.thumbnail),
    });
    const ms = navigator.mediaSession;
    const safe = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // action not supported on this browser
      }
    };
    safe("play", userPlay);
    safe("pause", () => userPause());
    if (isIOS() && !isLocal(currentTrack.id)) {
      if (usedAudioRef.current) for (const a of ["stop", "seekto", "seekbackward", "seekforward"] as MediaSessionAction[]) safe(a, null);
      safe("nexttrack", () => nextTrack());
      safe("previoustrack", () => prevTrack());
      return;
    }
    safe("stop", () => userPause(true));
    safe("nexttrack", () => nextTrack());
    safe("previoustrack", () => prevTrack());
    safe("seekto", (d) => {
      if (typeof d.seekTime === "number") {
        playerRef.current?.seekTo(d.seekTime, true);
        setProgress({ currentTime: d.seekTime });
      }
    });
    safe("seekbackward", (d) => {
      const t = Math.max(0, (playerRef.current?.getCurrentTime?.() || 0) - (d.seekOffset || 10));
      playerRef.current?.seekTo(t, true);
    });
    safe("seekforward", (d) => {
      const t = (playerRef.current?.getCurrentTime?.() || 0) + (d.seekOffset || 10);
      playerRef.current?.seekTo(t, true);
    });
  }, [currentTrack, nextTrack, prevTrack, userPlay, userPause]);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    if (isIOS() && !isLocal(currentTrack?.id)) {
      if (usedAudioRef.current) navigator.mediaSession.playbackState = "none"; // YouTube's own player reports it
      return;
    }
    navigator.mediaSession.playbackState = currentTrack ? (isPlaying ? "playing" : "paused") : "none";
  }, [currentTrack, isPlaying]);

  const seekTo = useCallback((sec: number) => {
    const d = progressState.duration;
    const clamped = Math.max(0, d > 0 ? Math.min(sec, d) : sec);
    setProgress({ currentTime: clamped });
    playerRef.current?.seekTo(clamped, true);
  }, []);

  const seekBy = useCallback(
    (delta: number) => {
      if (!currentTrackRef.current) return;
      seekTo(progressState.currentTime + delta);
    },
    [seekTo]
  );

  const setVolume = useCallback(
    (vol: number) => {
      const v = Math.round(Math.max(0, Math.min(100, vol)));
      volumeRef.current = { volume: v, muted: v === 0 ? volumeRef.current.muted : false };
      setVolumeState(v);
      setMuted(volumeRef.current.muted);
      storage.setVolume(v, volumeRef.current.muted);
      applyVolume(playerRef.current, true);
    },
    [applyVolume]
  );

  const toggleMute = useCallback(() => {
    const m = !volumeRef.current.muted;
    // Unmuting at 0 volume would stay silent; restore a sensible level.
    const v = !m && volumeRef.current.volume === 0 ? 50 : volumeRef.current.volume;
    volumeRef.current = { volume: v, muted: m };
    setMuted(m);
    setVolumeState(v);
    storage.setVolume(v, m);
    applyVolume(playerRef.current, true);
  }, [applyVolume]);

  const addToQueue = useCallback(
    (track: Track) => {
      setQueue((prev) => [...prev, track]);
      showIslandToast("Ditambahkan ke antrean");
    },
    [showIslandToast]
  );

  const playNextInQueue = useCallback(
    (track: Track) => {
      setQueue((prev) => [track, ...prev]);
      showIslandToast("Akan diputar berikutnya");
    },
    [showIslandToast]
  );

  const removeFromQueue = useCallback((index: number) => {
    setQueue((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const moveQueueItem = useCallback((from: number, to: number) => {
    setQueue((prev) => {
      if (to < 0 || to >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(from, 1);
      copy.splice(to, 0, item);
      return copy;
    });
  }, []);

  const clearQueue = useCallback(() => setQueue([]), []);
  const toggleShuffle = useCallback(() => setShuffle((s) => !s), []);
  const cycleRepeat = useCallback(
    () => setRepeat((r) => (r === "off" ? "all" : r === "all" ? "one" : "off")),
    []
  );

  const cycleSpeed = useCallback(() => {
    setSpeed((prev) => {
      const idx = SPEEDS.indexOf(prev);
      const next = SPEEDS[(idx + 1) % SPEEDS.length];
      speedRef.current = next;
      playerRef.current?.setPlaybackRate?.(next);
      return next;
    });
  }, []);

  const toggleAutoplay = useCallback(() => {
    setAutoplay((prev) => {
      const n = !prev;
      storage.setBool("autoplay", n);
      return n;
    });
  }, []);

  const toggleSponsorBlock = useCallback(() => {
    setSponsorBlock((prev) => {
      const n = !prev;
      storage.setBool("sponsorBlock", n);
      return n;
    });
  }, []);

  const toggleKaraoke = useCallback(() => {
    if (isLocal(currentTrackRef.current?.id)) {
      showIslandToast("Versi tanpa vokal hanya ada untuk lagu YouTube");
      return;
    }
    const n = !karaokeRef.current;
    karaokeRef.current = n;
    setKaraoke(n);
    storage.setBool("karaoke", n);
    karaokeQueueRef.current = [];

    const track = currentTrackRef.current;
    const p = playerRef.current;
    if (!track || !p || !playerReadyRef.current) return;
    const at = p.getCurrentTime?.() || 0;
    if (n) {
      loadKaraokeSource(track, at);
    } else {
      p.loadVideoById(track.id, Math.floor(at));
      p.playVideo?.();
      setLyricOffset(storage.getLyricOffset(track.id));
      showIslandToast("Vokal asli aktif");
    }
  }, [loadKaraokeSource, showIslandToast]);

  const toggleHqMode = useCallback(() => {
    setHqMode((prev) => {
      const n = !prev;
      storage.setBool("hqMode", n);
      playerRef.current?.setPlaybackQuality?.(n ? "highres" : "hd720");
      return n;
    });
  }, []);

  const openNowPlayingTab = useCallback((t: NowPlayingTab) => {
    setNowPlayingTab(t);
    setNowPlayingOpen(true);
  }, []);

  const setSleepTimer = useCallback(
    (minutes: number | null) => {
      setSleepMinutesLeft(minutes);
      showIslandToast(minutes ? `Timer tidur: berhenti dalam ${minutes} menit` : "Timer tidur dimatikan");
    },
    [showIslandToast]
  );

  const offsetKey = () => {
    const t = currentTrackRef.current;
    return t ? (karaokeRef.current && !isLocal(t.id) ? `${t.id}:k` : t.id) : "";
  };
  const adjustLyricOffset = useCallback((delta: number) => {
    setLyricOffset((prev) => {
      const next = Math.round((prev + delta) * 10) / 10;
      const k = offsetKey();
      if (k) storage.setLyricOffset(k, next);
      return next;
    });
  }, []);

  const resetLyricOffset = useCallback(() => {
    const k = offsetKey();
    if (k) storage.setLyricOffset(k, 0);
    setLyricOffset(0);
  }, []);

  const isFavorite = useCallback(
    (id: string) => favorites.some((t) => t.id === id),
    [favorites]
  );

  const toggleFavorite = useCallback(
    (track: Track) => {
      setFavorites((prev) => {
        const exists = prev.some((t) => t.id === track.id);
        const next = exists ? prev.filter((t) => t.id !== track.id) : [track, ...prev];
        storage.setFavorites(next);
        showIslandToast(exists ? "Dihapus dari Lagu yang Disukai" : "Ditambahkan ke Lagu yang Disukai");
        return next;
      });
    },
    [showIslandToast]
  );

  const createPlaylist = useCallback((name: string, initialTrack?: Track) => {
    const newPl: LocalPlaylist = {
      id: `pl_${Date.now()}`,
      name: name.trim() || "New Playlist",
      createdAt: Date.now(),
      tracks: initialTrack ? [initialTrack] : [],
    };
    setPlaylists((prev) => {
      const next = [newPl, ...prev];
      storage.setPlaylists(next);
      return next;
    });
    return newPl;
  }, []);

  const addTrackToPlaylist = useCallback((playlistId: string, track: Track) => {
    setPlaylists((prev) => {
      const next = prev.map((pl) => {
        if (pl.id !== playlistId) return pl;
        if (pl.tracks.some((t) => t.id === track.id)) return pl;
        return { ...pl, tracks: [...pl.tracks, track] };
      });
      storage.setPlaylists(next);
      return next;
    });
  }, []);

  const removeTrackFromPlaylist = useCallback((playlistId: string, trackId: string) => {
    setPlaylists((prev) => {
      const next = prev.map((pl) =>
        pl.id === playlistId
          ? { ...pl, tracks: pl.tracks.filter((t) => t.id !== trackId) }
          : pl
      );
      storage.setPlaylists(next);
      return next;
    });
  }, []);

  const renamePlaylist = useCallback((playlistId: string, name: string) => {
    const clean = name.trim();
    if (!clean) return;
    setPlaylists((prev) => {
      const next = prev.map((pl) => (pl.id === playlistId ? { ...pl, name: clean } : pl));
      storage.setPlaylists(next);
      return next;
    });
  }, []);

  const movePlaylistTrack = useCallback((playlistId: string, from: number, to: number) => {
    setPlaylists((prev) => {
      const next = prev.map((pl) => {
        if (pl.id !== playlistId || to < 0 || to >= pl.tracks.length) return pl;
        const copy = [...pl.tracks];
        const [item] = copy.splice(from, 1);
        copy.splice(to, 0, item);
        return { ...pl, tracks: copy };
      });
      storage.setPlaylists(next);
      return next;
    });
  }, []);

  const deletePlaylist = useCallback((playlistId: string) => {
    setPlaylists((prev) => {
      const next = prev.filter((pl) => pl.id !== playlistId);
      storage.setPlaylists(next);
      return next;
    });
  }, []);

  const deleteLocalTrack = useCallback(async (id: string) => {
    if (currentTrackRef.current?.id === id) {
      wantPlayRef.current = false;
      audioRef.current?.release();
      currentTrackRef.current = null;
      setCurrentTrack(null);
      setIsPlaying(false);
      setIsLoading(false);
      setProgress({ currentTime: 0, duration: 0 });
      setNowPlayingOpen(false);
    }
    await removeLocalTrack(id);
    const keep = (t: Track) => t.id !== id;
    const favs = storage.getFavorites().filter(keep);
    const lists = storage.getPlaylists().map((p) => ({ ...p, tracks: p.tracks.filter(keep) }));
    storage.setFavorites(favs);
    storage.setPlaylists(lists);
    setFavorites(favs);
    setPlaylists(lists);
    storage.removeFromStats(id); // before setHistory: the profile re-reads the stats then
    setHistory(storage.removeFromHistory(id));
    setQueue((q) => q.filter(keep));
    setRadioQueue((q) => q.filter(keep));
  }, []);

  const isSaved = useCallback((id: string) => saved.some((s) => s.id === id), [saved]);

  const toggleSaved = useCallback((col: Omit<SavedCollection, "savedAt">) => {
    setSaved((prev) => {
      const exists = prev.some((s) => s.id === col.id);
      const next = exists
        ? prev.filter((s) => s.id !== col.id)
        : [{ ...col, savedAt: Date.now() }, ...prev];
      storage.setSaved(next);
      return next;
    });
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      storage.setTheme(next);
      document.documentElement.setAttribute("data-theme", next);
      return next;
    });
  }, []);

  const value = useMemo<PlayerContextValue>(
    () => ({
      currentTrack,
      isPlaying,
      wantsPlay,
      isLoading,
      playbackNotice,
      queue,
      radioQueue,
      shuffle,
      repeat,
      speed,
      autoplay,
      sponsorBlock,
      karaoke,
      hqMode,
      sleepMinutesLeft,
      lyrics,
      plainLyrics,
      lyricsSource,
      lyricsNote,
      lyricsLoading,
      lyricOffset,
      islandToast,
      favorites,
      playlists,
      saved,
      history,
      theme,
      nowPlayingOpen,
      nowPlayingTab,
      setNowPlayingOpen,
      setNowPlayingTab,
      openNowPlayingTab,
      playTrack,
      togglePlay,
      userPlay,
      userPause,
      bgReport,
      closeBgReport,
      nextTrack,
      prevTrack,
      seekTo,
      addToQueue,
      playNextInQueue,
      removeFromQueue,
      moveQueueItem,
      clearQueue,
      toggleShuffle,
      cycleRepeat,
      cycleSpeed,
      toggleAutoplay,
      toggleSponsorBlock,
      toggleKaraoke,
      toggleHqMode,
      adjustLyricOffset,
      resetLyricOffset,
      showIslandToast,
      setSleepTimer,
      isFavorite,
      toggleFavorite,
      createPlaylist,
      renamePlaylist,
      addTrackToPlaylist,
      removeTrackFromPlaylist,
      movePlaylistTrack,
      deletePlaylist,
      isSaved,
      toggleSaved,
      toggleTheme,
      refreshLibrary,
      deleteLocalTrack,
      volume,
      muted,
      seekBy,
      setVolume,
      toggleMute,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bgReport, closeBgReport, currentTrack, isPlaying, wantsPlay, isLoading, playbackNotice, queue, radioQueue, shuffle, repeat, speed, autoplay, sponsorBlock, karaoke, hqMode, sleepMinutesLeft, lyrics, plainLyrics, lyricsSource, lyricsNote, lyricsLoading, lyricOffset, islandToast, favorites, playlists, saved, history, theme, nowPlayingOpen, nowPlayingTab, openNowPlayingTab, playTrack, togglePlay, userPlay, userPause, nextTrack, prevTrack, seekTo, addToQueue, playNextInQueue, removeFromQueue, moveQueueItem, clearQueue, toggleShuffle, cycleRepeat, cycleSpeed, toggleAutoplay, toggleSponsorBlock, toggleKaraoke, toggleHqMode, adjustLyricOffset, resetLyricOffset, showIslandToast, setSleepTimer, isFavorite, toggleFavorite, createPlaylist, renamePlaylist, addTrackToPlaylist, removeTrackFromPlaylist, movePlaylistTrack, deletePlaylist, isSaved, toggleSaved, toggleTheme, refreshLibrary, deleteLocalTrack, volume, muted, seekBy, setVolume, toggleMute]
  );

  return (
    <PlayerContext.Provider value={value}>
      {children}
      <div className="yt-host" aria-hidden="true">
        <div ref={ytHostRef} />
      </div>
    </PlayerContext.Provider>
  );
}

/** Lock-screen artwork in real sizes (YouTube thumbnails come in fixed variants). */
function mediaArtwork(thumb: string): MediaImage[] {
  const abs = (u: string) => new URL(u, window.location.origin).href;
  const out: MediaImage[] = [];
  const yt = thumb.match(/^https:\/\/i\.ytimg\.com\/vi\/([^/]+)\//);
  if (yt) {
    const id = yt[1];
    out.push(
      { src: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`, sizes: "320x180", type: "image/jpeg" },
      { src: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, sizes: "480x360", type: "image/jpeg" },
      { src: `https://i.ytimg.com/vi/${id}/sddefault.jpg`, sizes: "640x480", type: "image/jpeg" }
    );
  } else if (/googleusercontent\.com|ggpht\.com|\/api\/thumb/.test(thumb)) {
    // Square YT Music art: request explicit sizes through the same-origin proxy.
    const raw = thumb.startsWith("/api/thumb") ? decodeURIComponent(thumb.split("url=")[1] || "") : thumb;
    const base = raw.replace(/=w\d+-h\d+.*$/, "");
    if (base && base !== raw) {
      for (const s of [256, 512]) {
        out.push({ src: abs(`/api/thumb?url=${encodeURIComponent(`${base}=w${s}-h${s}-l90-rj`)}`), sizes: `${s}x${s}`, type: "image/jpeg" });
      }
    } else if (thumb) {
      out.push({ src: abs(thumb), sizes: "512x512", type: "image/jpeg" });
    }
  } else if (thumb) {
    out.push({ src: abs(thumb), type: "image/jpeg" } as MediaImage);
  }
  out.push({ src: abs("/icons/icon-512.png"), sizes: "512x512", type: "image/png" });
  return out;
}

export function usePlayer() {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error("usePlayer must be used within PlayerProvider");
  return ctx;
}

export function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}
