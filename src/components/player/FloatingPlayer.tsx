"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Heart, Pause, Play, SkipBack, SkipForward } from "lucide-react";
import { formatTime, getProgressSnapshot, usePlayer, useProgressSelector } from "@/context/PlayerContext";
import type { LyricLine, Track } from "@/types/music";

/**
 * Floating player ("picture-in-picture").
 *
 * - "document": Chrome/Edge/Firefox desktop. An always-on-top window with real HTML
 *   controls rendered through a React portal, so it shares the app's state.
 * - "video": Chrome Android, Safari iOS/macOS. Browsers only float <video> there, so the
 *   artwork, title and progress are drawn on a canvas and streamed into a muted video.
 *   The PiP window's play/pause and next/previous buttons drive the real player.
 * - "none": not supported; the button is hidden.
 *
 * This window never carries the sound: that comes from the app's YouTube player, and the
 * browser/OS decides whether it may keep playing after leaving the app.
 */

type PipMode = "document" | "video" | "none";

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
  const v = document.createElement("video") as HTMLVideoElement & { webkitSupportsPresentationMode?: (m: string) => boolean };
  if (document.pictureInPictureEnabled && typeof v.requestPictureInPicture === "function") return "video";
  if (typeof v.webkitSupportsPresentationMode === "function" && v.webkitSupportsPresentationMode("picture-in-picture")) return "video";
  return "none";
}

type SafariVideo = HTMLVideoElement & {
  webkitPresentationMode?: string;
  webkitSetPresentationMode?: (m: string) => void;
};

/** Some iPhones only report floating through Safari's own property. */
function isFloating(v: SafariVideo | null): boolean {
  return Boolean(v && (document.pictureInPictureElement === v || v.webkitPresentationMode === "picture-in-picture"));
}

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

const CANVAS_W = 640;
const CANVAS_H = 360;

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

/** Synced lyrics: small song header, the current line large, the next line dimmed. */
function drawLyrics(ctx: CanvasRenderingContext2D, img: HTMLImageElement | null, track: Track | null, lyrics: LyricLine[], offset: number) {
  const { currentTime, duration } = getProgressSnapshot();
  const pad = 28;
  const w = CANVAS_W - pad * 2;
  ctx.fillStyle = "#0e121d";
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  let x = pad;
  if (img && img.complete && img.naturalWidth) {
    const s = Math.min(img.naturalWidth, img.naturalHeight);
    ctx.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, pad, pad, 56, 56);
    x += 72;
  }
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 24px Manrope, system-ui, sans-serif";
  ctx.fillText(wrapText(ctx, track?.title || "DitsLys", CANVAS_W - x - pad, 1)[0] || "", x, pad + 24, CANVAS_W - x - pad);
  ctx.fillStyle = "rgba(255,255,255,0.68)";
  ctx.font = "600 19px Manrope, system-ui, sans-serif";
  ctx.fillText(wrapText(ctx, track?.artist || "", CANVAS_W - x - pad, 1)[0] || "", x, pad + 50, CANVAS_W - x - pad);

  const t = currentTime + offset;
  let idx = -1;
  while (idx + 1 < lyrics.length && lyrics[idx + 1].timeSec <= t) idx++;
  ctx.fillStyle = "#ff7a59";
  ctx.font = "800 38px Manrope, system-ui, sans-serif";
  let y = 150;
  for (const l of wrapText(ctx, (idx >= 0 && lyrics[idx].text) || "♪", w, 3)) {
    ctx.fillText(l, pad, y, w);
    y += 46;
  }
  const next = lyrics.slice(idx + 1).find((l) => l.text)?.text;
  if (next) {
    ctx.fillStyle = "rgba(255,255,255,0.5)";
    ctx.font = "600 24px Manrope, system-ui, sans-serif";
    ctx.fillText(wrapText(ctx, next, w, 1)[0], pad, y + 6, w);
  }
  ctx.fillStyle = "rgba(255,255,255,0.22)";
  ctx.fillRect(pad, CANVAS_H - pad, w, 6);
  ctx.fillStyle = "#ff7a59";
  ctx.fillRect(pad, CANVAS_H - pad, duration > 0 ? (w * Math.min(currentTime, duration)) / duration : 0, 6);
}

function drawFrame(ctx: CanvasRenderingContext2D, img: HTMLImageElement | null, track: Track | null, playing: boolean, lyrics: LyricLine[], offset: number) {
  if (lyrics.length > 0) {
    drawLyrics(ctx, img, track, lyrics, offset);
    return;
  }
  const { currentTime, duration } = getProgressSnapshot();
  ctx.fillStyle = "#0e121d";
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  const pad = 28;
  const art = CANVAS_H - pad * 2;
  if (img && img.complete && img.naturalWidth) {
    // cover-crop into a square
    const s = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = (img.naturalWidth - s) / 2;
    const sy = (img.naturalHeight - s) / 2;
    ctx.save();
    ctx.beginPath();
    const r = 18;
    ctx.moveTo(pad + r, pad);
    ctx.arcTo(pad + art, pad, pad + art, pad + art, r);
    ctx.arcTo(pad + art, pad + art, pad, pad + art, r);
    ctx.arcTo(pad, pad + art, pad, pad, r);
    ctx.arcTo(pad, pad, pad + art, pad, r);
    ctx.clip();
    ctx.drawImage(img, sx, sy, s, s, pad, pad, art, art);
    ctx.restore();
  }
  const x = pad * 2 + art;
  const w = CANVAS_W - x - pad;
  const fit = (text: string, max: number) => {
    let t = text;
    while (ctx.measureText(t).width > max && t.length > 1) t = t.slice(0, -2);
    return t === text ? t : `${t.trimEnd()}…`;
  };
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 30px Manrope, system-ui, sans-serif";
  ctx.fillText(fit(track?.title || "DitsLys", w), x, pad + 60);
  ctx.fillStyle = "rgba(255,255,255,0.68)";
  ctx.font = "600 22px Manrope, system-ui, sans-serif";
  ctx.fillText(fit(track?.artist || "", w), x, pad + 96);
  // progress
  const by = CANVAS_H - pad - 40;
  ctx.fillStyle = "rgba(255,255,255,0.22)";
  ctx.fillRect(x, by, w, 6);
  ctx.fillStyle = "#ff7a59";
  ctx.fillRect(x, by, duration > 0 ? (w * Math.min(currentTime, duration)) / duration : 0, 6);
  ctx.fillStyle = "rgba(255,255,255,0.68)";
  ctx.font = "600 18px Manrope, system-ui, sans-serif";
  ctx.fillText(`${formatTime(currentTime)} / ${formatTime(duration)}`, x, by + 32);
  ctx.fillText(playing ? "Sedang diputar" : "Dijeda", x, pad + 132);
}

export function PipProvider({ children }: { children: React.ReactNode }) {
  const player = usePlayer();
  const [mode, setMode] = useState<PipMode>("none");
  const [docWin, setDocWin] = useState<DocPipWindow | null>(null);
  const [videoActive, setVideoActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const latest = {
    track: player.currentTrack,
    playing: player.isPlaying,
    toggle: player.togglePlay,
    lyrics: player.lyrics,
    offset: player.lyricOffset,
  };
  const stateRef = useRef(latest);
  stateRef.current = latest;
  const syncing = useRef(false);
  const lastSwitchRef = useRef(0);

  useEffect(() => {
    const onSwitch = () => {
      lastSwitchRef.current = Date.now();
    };
    document.addEventListener("visibilitychange", onSwitch);
    return () => document.removeEventListener("visibilitychange", onSwitch);
  }, []);

  useEffect(() => setMode(detectMode()), []);

  const close = useCallback(() => {
    if (docWin) docWin.close();
    const v = videoRef.current as SafariVideo | null;
    if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {});
    else if (isFloating(v)) v?.webkitSetPresentationMode?.("inline");
  }, [docWin]);

  /** Canvas + silent video, built once and kept ready so opening needs only the tap itself. */
  const prepareVideo = useCallback(() => {
    let canvas = canvasRef.current;
    let video = videoRef.current;
    if (!canvas || !video) {
      canvas = document.createElement("canvas");
      canvas.width = CANVAS_W;
      canvas.height = CANVAS_H;
      video = document.createElement("video");
      video.muted = true;
      video.playsInline = true;
      video.setAttribute("playsinline", "");
      video.className = "pip-video";
      canvas.className = "pip-video";
      canvas.setAttribute("aria-hidden", "true");
      video.setAttribute("aria-hidden", "true");
      document.body.append(canvas, video);
      video.srcObject = (canvas as HTMLCanvasElement & { captureStream: (fps?: number) => MediaStream }).captureStream(15);
      canvasRef.current = canvas;
      videoRef.current = video;
      // The PiP window's own play/pause buttons control this video: forward them to the player.
      // Browsers can fire a stray pause while the app goes to the background; only treat it as
      // the listener's pause if the video is still paused a moment later.
      video.addEventListener("pause", () => {
        if (syncing.current) return;
        window.setTimeout(() => {
          const v = videoRef.current;
          if (!v || !v.paused || !stateRef.current.playing || !isFloating(v)) return;
          // Leaving the app can pause this silent video by itself: restart it, don't stop the music.
          if (Date.now() - lastSwitchRef.current < 1500) v.play().catch(() => {});
          else stateRef.current.toggle();
        }, 300);
      });
      video.addEventListener("play", () => {
        if (!syncing.current && !stateRef.current.playing && isFloating(video)) stateRef.current.toggle();
      });
      video.addEventListener("enterpictureinpicture", () => setVideoActive(true));
      video.addEventListener("leavepictureinpicture", () => setVideoActive(false));
      video.addEventListener("webkitpresentationmodechanged", () => setVideoActive(isFloating(videoRef.current)));
    }
    return video;
  }, []);

  const draw = useCallback(() => {
    const ctx = canvasRef.current?.getContext("2d");
    const s = stateRef.current;
    if (ctx) drawFrame(ctx, imgRef.current, s.track, s.playing, s.lyrics, s.offset);
  }, []);

  const openVideo = useCallback(async () => {
    const v = prepareVideo() as SafariVideo;
    // The video has no picture until the canvas changes, and Safari's play() waits for one:
    // keep drawing until the window is open.
    draw();
    const iv = window.setInterval(draw, 60);
    syncing.current = true;
    try {
      await v.play();
      if (typeof v.requestPictureInPicture === "function") await v.requestPictureInPicture();
      else v.webkitSetPresentationMode?.("picture-in-picture");
    } finally {
      window.clearInterval(iv);
      syncing.current = false;
    }
  }, [draw, prepareVideo]);

  const hasTrack = Boolean(player.currentTrack);
  useEffect(() => {
    if (mode !== "video" || !hasTrack) return;
    prepareVideo();
    draw();
  }, [mode, hasTrack, prepareVideo, draw]);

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
      } else if (mode === "video") {
        await openVideo();
      }
    } catch {
      player.showIslandToast("Pemutar mengambang tidak bisa dibuka di browser ini");
    }
  }, [mode, openVideo, player]);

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
    // If the phone paused the song because the app was left, keep the window running:
    // pausing it too would let the phone freeze the page before the song can resume.
    const run = player.isPlaying || (document.hidden && player.wantsPlay());
    const p = run ? video.play() : (video.pause(), Promise.resolve());
    Promise.resolve(p)
      .catch(() => {})
      .finally(() => {
        syncing.current = false;
      });
    return () => clearInterval(iv);
  }, [draw, videoActive, player.isPlaying, player.wantsPlay, player.currentTrack]);

  // Let the browser open the floating player automatically when the user switches away
  // (Chrome's automatic picture-in-picture for media sites), where supported.
  useEffect(() => {
    if (mode === "none" || !("mediaSession" in navigator)) return;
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
    () => ({ mode, active: Boolean(docWin) || videoActive, open, close }),
    [mode, docWin, videoActive, open, close]
  );

  return (
    <PipContext.Provider value={value}>
      {children}
      {docWin && createPortal(<PipPlayer />, docWin.document.body)}
    </PipContext.Provider>
  );
}

export function usePip(): PipValue {
  const ctx = useContext(PipContext);
  if (!ctx) throw new Error("usePip must be used within PipProvider");
  return ctx;
}
