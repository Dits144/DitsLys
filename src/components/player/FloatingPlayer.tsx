"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Heart, Pause, Play, SkipBack, SkipForward, X } from "lucide-react";
import { formatTime, getProgressSnapshot, isIOS, usePlayer, useProgressSelector } from "@/context/PlayerContext";
import { endBackgroundLog, logBackground, startBackgroundLog } from "@/lib/backgroundLog";
import { isLocal } from "@/lib/localMusic";
import type { LyricLine, Track } from "@/types/music";

/**
 * Floating player ("picture-in-picture").
 *
 * - "document": Chrome/Edge/Firefox desktop. An always-on-top window with real HTML
 *   controls rendered through a React portal, so it shares the app's state.
 * - "video": Chrome Android, Safari iOS/macOS. Browsers only float <video> there, so the
 *   artwork, title and progress are drawn on a canvas and streamed into a muted video.
 *   The PiP window's play/pause and next/previous buttons drive the real player.
 * - "card": iPhone Home Screen app. iOS opens no floating window there, so the widget video goes
 *   full screen instead. A small card inside the app is the fallback, also for Safari.
 * - "none": not supported; the button is hidden.
 *
 * This window never carries the sound: that comes from the app's YouTube player, and the
 * browser/OS decides whether it may keep playing after leaving the app.
 */

/** Leaving the app can pause the silent widget video by itself; within this time that is not the listener. */
const LEAVE_WINDOW_MS = 1500;

/** How long a song the phone paused gets to come back. The running widget keeps the page awake meanwhile. */
const RESUME_WINDOW_MS = 12000;

type PipMode = "document" | "video" | "card" | "none";

interface PipValue {
  mode: PipMode;
  active: boolean;
  open: () => Promise<void>;
  close: () => void;
}

const PipContext = createContext<PipValue | null>(null);

type DocPipWindow = Window & { document: Document };
type DocumentPiP = { requestWindow: (o: { width: number; height: number }) => Promise<DocPipWindow>; window: DocPipWindow | null };

function detectMode(): PipMode {
  if (typeof window === "undefined") return "none";
  if ("documentPictureInPicture" in window) return "document";
  // Opened from the Home Screen icon, iOS reports picture-in-picture as available but never opens it.
  if (isIOS() && window.matchMedia("(display-mode: standalone)").matches) return "card";
  const v = document.createElement("video") as HTMLVideoElement & { webkitSupportsPresentationMode?: (m: string) => boolean };
  if (document.pictureInPictureEnabled && typeof v.requestPictureInPicture === "function") return "video";
  if (typeof v.webkitSupportsPresentationMode === "function" && v.webkitSupportsPresentationMode("picture-in-picture")) return "video";
  return "none";
}

type SafariVideo = HTMLVideoElement & {
  webkitPresentationMode?: string;
  webkitSetPresentationMode?: (m: string) => void;
  webkitDisplayingFullscreen?: boolean;
  webkitEnterFullscreen?: () => void;
};

/** Some iPhones only report floating through Safari's own property. */
function isFloating(v: SafariVideo | null): boolean {
  return Boolean(v && (document.pictureInPictureElement === v || v.webkitPresentationMode === "picture-in-picture"));
}

/** Floating, or filling the iPhone's screen. */
function isShown(v: SafariVideo | null): boolean {
  return isFloating(v) || Boolean(v?.webkitDisplayingFullscreen);
}

/** Longest wait for the widget to open before telling the listener. */
const OPEN_LIMIT_MS = 5000;

const NO_ANSWER = "Safari tidak menjawab";
const NOT_READY = "video belum siap";
const IN_TAP = " (diminta di dalam ketukan)";

/** Short code for the toast, which has room for one line; the full reason goes to the background log. */
function failCode(reason: string): string {
  if (reason === NO_ANSWER) return "W1";
  if (reason === NOT_READY) return "W2";
  if (/activation|gesture/i.test(reason)) return reason.endsWith(IN_TAP) ? "W6" : "W3";
  if (/processing/i.test(reason)) return "W4";
  return "W5";
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Same-origin URL for artwork so the canvas isn't tainted. */
function proxied(src: string): string {
  if (!src || src.startsWith("/")) return src;
  try {
    const u = new URL(src);
    if (["i.ytimg.com", "yt3.googleusercontent.com", "lh3.googleusercontent.com", "yt3.ggpht.com"].includes(u.hostname)) {
      return `/api/thumb?url=${encodeURIComponent(src)}`;
    }
  } catch {
    // ignore
  }
  return src;
}

function copyStyles(target: Document) {
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const css = Array.from(sheet.cssRules).map((r) => r.cssText).join("\n");
      const style = target.createElement("style");
      style.textContent = css;
      target.head.appendChild(style);
    } catch {
      if (sheet.href) {
        const link = target.createElement("link");
        link.rel = "stylesheet";
        link.href = sheet.href;
        target.head.appendChild(link);
      }
    }
  }
  target.documentElement.className = document.documentElement.className;
  target.documentElement.dataset.theme = document.documentElement.dataset.theme || "dark";
}

/* ---------- Document PiP content ---------- */

function PipProgress() {
  const ratio = useProgressSelector((p) => (p.duration > 0 ? Math.round((p.currentTime / p.duration) * 400) / 400 : 0));
  const label = useProgressSelector((p) => `${formatTime(Math.floor(p.currentTime))} / ${formatTime(p.duration)}`);
  return (
    <div className="pip__progress">
      <div className="pip__bar" aria-hidden>
        <div style={{ ["--ratio" as string]: ratio } as React.CSSProperties} />
      </div>
      <span className="tnum">{label}</span>
    </div>
  );
}

function PipPlayer() {
  const { currentTrack, isPlaying, togglePlay, nextTrack, prevTrack, isFavorite, toggleFavorite } = usePlayer();
  if (!currentTrack) {
    return <div className="pip pip--empty">Pilih lagu di DitsLys untuk mulai mendengarkan.</div>;
  }
  const fav = isFavorite(currentTrack.id);
  return (
    <div className="pip">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="pip__art" src={currentTrack.thumbnail} alt="" />
      <div className="pip__body">
        <div className="pip__meta">
          <div className="pip__title" title={currentTrack.title}>
            {currentTrack.title}
          </div>
          <div className="pip__artist">{currentTrack.artist}</div>
        </div>
        <PipProgress />
        <div className="pip__controls">
          <button className={`pip__btn ${fav ? "is-on" : ""}`} onClick={() => toggleFavorite(currentTrack)} aria-pressed={fav} aria-label={fav ? "Hapus dari Lagu yang Disukai" : "Simpan ke Lagu yang Disukai"}>
            <Heart size={18} fill={fav ? "currentColor" : "none"} />
          </button>
          <button className="pip__btn" onClick={prevTrack} aria-label="Sebelumnya">
            <SkipBack size={20} fill="currentColor" />
          </button>
          <button className="pip__btn pip__btn--main" onClick={togglePlay} aria-label={isPlaying ? "Jeda" : "Putar"}>
            {isPlaying ? <Pause size={22} fill="currentColor" /> : <Play size={22} fill="currentColor" style={{ marginLeft: 2 }} />}
          </button>
          <button className="pip__btn" onClick={nextTrack} aria-label="Berikutnya">
            <SkipForward size={20} fill="currentColor" />
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- Video PiP (canvas) ---------- */

const CANVAS_W = 360;
const CANVAS_H = 640;

function wrapText(ctx: CanvasRenderingContext2D, text: string, max: number, maxLines: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > max) {
      out.push(line);
      line = word;
    } else line = next;
  }
  if (line) out.push(line);
  if (out.length > maxLines) {
    out.length = maxLines;
    out[maxLines - 1] += "…";
  }
  return out;
}

/** Portrait frame: lyrics scrolling around the current line, or the cover when there are none. */
function drawFrame(ctx: CanvasRenderingContext2D, img: HTMLImageElement | null, track: Track | null, playing: boolean, lyrics: LyricLine[], offset: number) {
  const { currentTime, duration } = getProgressSnapshot();
  const pad = 24;
  const w = CANVAS_W - pad * 2;
  const mid = CANVAS_W / 2;
  const cover = img && img.complete && img.naturalWidth ? img : null;
  const drawCover = (x: number, y: number, dw: number, dh: number) => {
    if (!cover) return;
    const scale = Math.min(cover.naturalWidth / dw, cover.naturalHeight / dh);
    const sw = dw * scale;
    const sh = dh * scale;
    ctx.drawImage(cover, (cover.naturalWidth - sw) / 2, (cover.naturalHeight - sh) / 2, sw, sh, x, y, dw, dh);
  };
  ctx.fillStyle = "#0e121d";
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  ctx.globalAlpha = 0.14;
  drawCover(0, 0, CANVAS_W, CANVAS_H);
  ctx.globalAlpha = 1;
  ctx.textAlign = "center";

  if (lyrics.length > 0) {
    const t = currentTime + offset;
    let idx = -1;
    while (idx + 1 < lyrics.length && lyrics[idx + 1].timeSec <= t) idx++;
    const now = Math.max(0, idx);
    const blocks = lyrics.slice(Math.max(0, now - 3), now + 6).map((l, i) => {
      const line = Math.max(0, now - 3) + i;
      const active = line === idx;
      const font = `${active ? "800 30px" : "600 20px"} Manrope, system-ui, sans-serif`;
      ctx.font = font;
      const rows = wrapText(ctx, l.text || "♪", w, 4);
      const lh = active ? 38 : 28;
      return { line, active, font, rows, lh, h: rows.length * lh };
    });
    const before = blocks.filter((b) => b.line < now).reduce((n, b) => n + b.h + 14, 0);
    const center = blocks.find((b) => b.line === now);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, CANVAS_W, CANVAS_H - 116); // keep clear of the song title
    ctx.clip();
    let y = (CANVAS_H - 116) / 2 - before - (center ? center.h / 2 : 0);
    for (const b of blocks) {
      ctx.font = b.font;
      ctx.fillStyle = b.active ? "#ff7a59" : "rgba(255,255,255,0.5)";
      b.rows.forEach((row, i) => ctx.fillText(row, mid, y + (i + 0.75) * b.lh, w));
      y += b.h + 14;
    }
    ctx.restore();
  } else {
    drawCover(pad, 84, w, w);
    ctx.fillStyle = "rgba(255,255,255,0.68)";
    ctx.font = "600 19px Manrope, system-ui, sans-serif";
    ctx.fillText(playing ? "Sedang diputar" : "Dijeda", mid, 54, w);
  }

  ctx.fillStyle = "#ffffff";
  ctx.font = "800 24px Manrope, system-ui, sans-serif";
  ctx.fillText(wrapText(ctx, track?.title || "DitsLys", w, 1)[0] || "", mid, CANVAS_H - 78, w);
  ctx.fillStyle = "rgba(255,255,255,0.68)";
  ctx.font = "600 18px Manrope, system-ui, sans-serif";
  ctx.fillText(wrapText(ctx, track?.artist || "", w, 1)[0] || "", mid, CANVAS_H - 50, w);
  ctx.fillStyle = "rgba(255,255,255,0.22)";
  ctx.fillRect(pad, CANVAS_H - 28, w, 6);
  ctx.fillStyle = "#ff7a59";
  ctx.fillRect(pad, CANVAS_H - 28, duration > 0 ? (w * Math.min(currentTime, duration)) / duration : 0, 6);
}

export function PipProvider({ children }: { children: React.ReactNode }) {
  const player = usePlayer();
  const [mode, setMode] = useState<PipMode>("none");
  const [docWin, setDocWin] = useState<DocPipWindow | null>(null);
  const [videoActive, setVideoActive] = useState(false);
  const [card, setCard] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const latest = {
    track: player.currentTrack,
    playing: player.isPlaying,
    loading: player.isLoading,
    play: player.userPlay,
    pause: player.userPause,
    wants: player.wantsPlay,
    lyrics: player.lyrics,
    offset: player.lyricOffset,
    toast: player.showIslandToast,
  };
  const stateRef = useRef(latest);
  stateRef.current = latest;
  const syncing = useRef(false);
  const lastSwitchRef = useRef(0);
  const hintedRef = useRef(false);
  /** A picture-in-picture request Safari has not answered yet. */
  const pipPending = useRef(false);
  const primeTimer = useRef(0);
  const resumeUntil = useRef(0);

  useEffect(() => {
    const onSwitch = () => {
      lastSwitchRef.current = Date.now();
    };
    document.addEventListener("visibilitychange", onSwitch);
    return () => document.removeEventListener("visibilitychange", onSwitch);
  }, []);

  useEffect(() => setMode(detectMode()), []);

  const close = useCallback(() => {
    setCard(false);
    if (docWin) docWin.close();
    const v = videoRef.current as SafariVideo | null;
    if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {});
    else if (isFloating(v)) v?.webkitSetPresentationMode?.("inline");
  }, [docWin]);

  /** Canvas + silent video, built once. The stream between them starts with the first tap on the widget button. */
  const prepareVideo = useCallback(() => {
    let canvas = canvasRef.current;
    let video = videoRef.current;
    if (!canvas || !video) {
      canvas = document.createElement("canvas");
      canvas.width = CANVAS_W;
      canvas.height = CANVAS_H;
      video = document.createElement("video");
      video.muted = true;
      video.autoplay = true;
      video.playsInline = true;
      video.setAttribute("playsinline", "");
      video.className = "pip-video";
      canvas.className = "pip-video";
      canvas.setAttribute("aria-hidden", "true");
      video.setAttribute("aria-hidden", "true");
      document.body.append(canvas, video);
      canvasRef.current = canvas;
      videoRef.current = video;
      // The PiP window's own play/pause buttons control this video: forward them to the player.
      // Browsers can fire a stray pause while the app goes to the background; only treat it as
      // the listener's pause if the video is still paused a moment later.
      video.addEventListener("pause", () => {
        if (syncing.current) return;
        window.setTimeout(() => {
          const v = videoRef.current;
          if (!v || !v.paused || !isShown(v)) return;
          if (document.hidden && !isFloating(v)) return; // iOS paused the full-screen video on leaving
          const s = stateRef.current;
          if (!s.playing) {
            if (Date.now() < resumeUntil.current) {
              v.play().catch(() => {}); // the song is still being restarted
              return;
            }
            // iPhone paused the song and it did not come back: pause YouTube properly and wait for
            // the widget's play button. Forcing it further leaves YouTube flickering when that tap comes.
            if (isIOS() && s.track && !isLocal(s.track.id) && !s.loading && s.wants()) {
              logBackground("menunggu tombol putar di widget");
              s.pause(true);
            }
            return;
          }
          // Leaving the app can pause this silent video by itself: restart it, don't stop the music.
          if (Date.now() - lastSwitchRef.current < LEAVE_WINDOW_MS && stateRef.current.wants()) v.play().catch(() => {});
          else stateRef.current.pause();
        }, isFloating(videoRef.current) ? 300 : 900); // full screen: leave time to see whether the app was left
      });
      video.addEventListener("play", () => {
        // Never skip this: a tap on the widget's play button may land while the video is being synced.
        if (!isShown(video) || video?.paused) return;
        if (!stateRef.current.playing) logBackground("tombol putar di widget");
        stateRef.current.play();
      });
      video.addEventListener("enterpictureinpicture", () => setVideoActive(true));
      video.addEventListener("leavepictureinpicture", () => setVideoActive(false));
      video.addEventListener("webkitbeginfullscreen", () => setVideoActive(true));
      video.addEventListener("webkitendfullscreen", () => setVideoActive(isFloating(videoRef.current)));
      video.addEventListener("webkitpresentationmodechanged", () => setVideoActive(isShown(videoRef.current)));
    }
    return video;
  }, []);

  const draw = useCallback(() => {
    const ctx = canvasRef.current?.getContext("2d");
    const s = stateRef.current;
    if (ctx) drawFrame(ctx, imgRef.current, s.track, s.playing, s.lyrics, s.offset);
  }, []);

  /** Get the silent video its first picture ahead of time, so the widget button never has to wait. */
  const primeVideo = useCallback(() => {
    const v = prepareVideo();
    if (v.readyState >= 2) return v;
    if (!v.srcObject) {
      const canvas = canvasRef.current as HTMLCanvasElement & { captureStream: (fps?: number) => MediaStream };
      v.srcObject = canvas.captureStream(15);
    }
    // The canvas only sends a picture when it is drawn on.
    draw();
    window.clearInterval(primeTimer.current);
    const until = Date.now() + OPEN_LIMIT_MS;
    primeTimer.current = window.setInterval(() => {
      draw();
      if (v.readyState >= 2 || Date.now() > until) window.clearInterval(primeTimer.current);
    }, 60);
    v.play().catch(() => {}); // Low Power Mode refuses this without a tap; the next tap tries again
    return v;
  }, [draw, prepareVideo]);

  /** Opens the window; returns why not, or "" when it is open. */
  const openVideo = useCallback(async (): Promise<string> => {
    const v = primeVideo() as SafariVideo;
    const ready = v.readyState >= 2;
    // The video has no picture until the canvas changes, and Safari's play() waits for one:
    // keep drawing until the window is open.
    draw();
    const iv = window.setInterval(draw, 60);
    window.setTimeout(() => window.clearInterval(iv), OPEN_LIMIT_MS);
    syncing.current = true;
    lastSwitchRef.current = Date.now(); // starting the song can disturb this video for a moment
    let reason = "";
    let refused = "";
    try {
      // Safari up to 17 only opens the window from inside the tap itself, so nothing may be awaited
      // before asking. Waiting is the last resort for a video that has no picture yet.
      if (ready) v.play().catch(() => {});
      else await v.play();
      if (pipPending.current && v.webkitSetPresentationMode) {
        // Safari never answered the last request and refuses a second one; its own call still works.
        v.webkitSetPresentationMode("picture-in-picture");
      } else if (typeof v.requestPictureInPicture === "function") {
        pipPending.current = true;
        v.requestPictureInPicture()
          .catch((err: unknown) => {
            refused = `${err instanceof Error ? `${err.name}: ${err.message}` : String(err)}${ready ? IN_TAP : ""}`;
            // Still inside the tap here: Safari's own call has different rules, so try that too.
            v.webkitSetPresentationMode?.("picture-in-picture");
          })
          .finally(() => {
            pipPending.current = false;
          });
      } else v.webkitSetPresentationMode?.("picture-in-picture");
      // Safari can refuse without an error: check that the window is really there.
      for (let i = 0; i < (refused ? 10 : 25) && !isFloating(v); i++) await wait(100);
      if (!isFloating(v)) reason = refused || NO_ANSWER;
    } catch (err) {
      reason = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    } finally {
      window.clearInterval(iv);
      syncing.current = false;
    }
    return reason;
  }, [draw, primeVideo]);

  // Any tap gets the video ready (picking a song, for example), well before the widget button is used.
  useEffect(() => {
    if (mode !== "video" && mode !== "card") return;
    primeVideo();
    document.addEventListener("click", primeVideo, true);
    return () => {
      document.removeEventListener("click", primeVideo, true);
      window.clearInterval(primeTimer.current);
    };
  }, [mode, primeVideo]);

  // iPhone: YouTube songs only survive leaving the app while the widget is open. Say so once per visit.
  const songId = player.currentTrack?.id;
  useEffect(() => {
    if (mode !== "video" || !songId || hintedRef.current || !isIOS() || isLocal(songId)) return;
    hintedRef.current = true;
    stateRef.current.toast("Buka widget sebelum keluar");
  }, [mode, songId]);

  const open = useCallback(async () => {
    try {
      if (mode === "document") {
        const dpip = (window as unknown as { documentPictureInPicture: DocumentPiP }).documentPictureInPicture;
        if (dpip.window) {
          dpip.window.focus();
          return;
        }
        const win = await dpip.requestWindow({ width: 380, height: 132 });
        copyStyles(win.document);
        win.document.title = "DitsLys";
        win.document.body.classList.add("pip-body");
        win.addEventListener("pagehide", () => setDocWin(null), { once: true });
        setDocWin(win);
      } else if (mode === "card") {
        const v = primeVideo() as SafariVideo;
        lastSwitchRef.current = Date.now();
        v.play().catch(() => {});
        try {
          v.webkitEnterFullscreen?.(); // must be asked for inside the tap
        } catch {
          // no picture yet: the card below takes over
        }
        await wait(1000);
        if (!v.webkitDisplayingFullscreen) setCard(true);
      } else if (mode === "video") {
        hintedRef.current = true;
        const reason = await Promise.race([openVideo(), wait(OPEN_LIMIT_MS).then(() => NOT_READY)]);
        if (reason) {
          startBackgroundLog(`widget gagal dibuka | ${reason} | siap ${videoRef.current?.readyState} | ${navigator.userAgent}`);
          endBackgroundLog("selesai");
        }
        if (reason && isIOS()) setCard(true);
        if (reason) player.showIslandToast(`Widget gagal (${failCode(reason)}), coba lagi`, 8000);
        else {
          setCard(false);
          // Opening the window can pause the song: start it again unless the listener paused it.
          window.setTimeout(() => {
            const s = stateRef.current;
            if (s.wants() && !s.playing && !s.loading) s.play();
          }, 600);
        }
      }
    } catch {
      player.showIslandToast("Widget tidak bisa dibuka di browser ini");
    }
  }, [mode, openVideo, player, primeVideo]);

  // Keep the canvas artwork image in sync with the current track.
  useEffect(() => {
    const t = player.currentTrack;
    if (!t) return;
    const img = new Image();
    img.decoding = "async";
    img.crossOrigin = "anonymous"; // an image without CORS would block the canvas from streaming
    img.src = proxied(t.thumbnail);
    imgRef.current = img;
  }, [player.currentTrack]);

  // Redraw the video frame while floating; keep its paused state in step with the player.
  useEffect(() => {
    if (!videoActive) return;
    const video = videoRef.current;
    if (!video) return;
    draw();
    const iv = setInterval(draw, 250);
    syncing.current = true;
    // Mirror the song. One the phone paused first gets time to come back, then the play button shows.
    let late = 0;
    const id = player.currentTrack?.id;
    if (!player.isPlaying && isIOS() && id && !isLocal(id) && player.wantsPlay()) {
      resumeUntil.current = Date.now() + RESUME_WINDOW_MS;
      late = window.setTimeout(() => {
        resumeUntil.current = 0;
        video.pause();
      }, RESUME_WINDOW_MS);
    } else resumeUntil.current = 0;
    const p = player.isPlaying || late ? video.play() : (video.pause(), Promise.resolve());
    Promise.resolve(p)
      .catch(() => {})
      .finally(() => {
        syncing.current = false;
      });
    return () => {
      clearInterval(iv);
      window.clearTimeout(late);
    };
  }, [draw, videoActive, player.isPlaying, player.wantsPlay, player.currentTrack]);

  // Let the browser open the floating player automatically when the user switches away
  // (Chrome's automatic picture-in-picture for media sites), where supported.
  useEffect(() => {
    if (mode === "none" || isIOS() || !("mediaSession" in navigator)) return;
    try {
      navigator.mediaSession.setActionHandler("enterpictureinpicture" as MediaSessionAction, () => {
        open();
      });
    } catch {
      // action not supported in this browser
    }
    return () => {
      try {
        navigator.mediaSession.setActionHandler("enterpictureinpicture" as MediaSessionAction, null);
      } catch {
        // ignore
      }
    };
  }, [mode, open]);

  const value = useMemo<PipValue>(
    () => ({ mode, active: Boolean(docWin) || videoActive || card, open, close }),
    [mode, docWin, videoActive, card, open, close]
  );

  return (
    <PipContext.Provider value={value}>
      {children}
      {docWin && createPortal(<PipPlayer />, docWin.document.body)}
      {card && player.currentTrack && (
        <div className="pip-card" role="region" aria-label="Widget pemutar">
          <PipPlayer />
          <button className="pip__btn pip-card__close" onClick={close} aria-label="Tutup widget">
            <X size={16} />
          </button>
        </div>
      )}
    </PipContext.Provider>
  );
}

export function usePip(): PipValue {
  const ctx = useContext(PipContext);
  if (!ctx) throw new Error("usePip must be used within PipProvider");
  return ctx;
}
