"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Check, Maximize2, Pause, Play, SkipBack, SkipForward } from "lucide-react";
import { formatTime, usePlayer, useProgressSelector } from "@/context/PlayerContext";
import { useAppUI } from "../AppUI";
import { Artwork } from "../ui/Artwork";
import { useActiveLyricIndex } from "./LyricsView";

/**
 * In-app "Dynamic Island" for phones.
 *
 * - iPhone with a hardware Dynamic Island, opened from the Home Screen (status bar
 *   overlays the page, safe-area-inset-top ≥ 51px): the black pill sits exactly on the
 *   hardware island and grows out of it, so content stays clear of the camera.
 * - Everywhere else (Android, notch iPhones, browser tabs): a floating pill under the
 *   status bar.
 *
 * States: compact (artwork + live lyric line when the song has one + equaliser), toast (short confirmations), expanded (controls).
 * This lives inside the app; the system-level island/notification comes from Media Session.
 */

type Mode = "compact" | "toast" | "expanded";

function useHugsHardwareIsland(): boolean {
  const [hug, setHug] = useState(false);
  useLayoutEffect(() => {
    const probe = document.createElement("div");
    probe.style.cssText = "position:fixed;top:0;left:0;height:env(safe-area-inset-top,0px);width:1px;visibility:hidden;pointer-events:none";
    document.body.appendChild(probe);
    const measure = () => {
      const inset = probe.getBoundingClientRect().height;
      const iphone = /iPhone/.test(navigator.userAgent);
      // Dynamic Island iPhones report 59–62pt in portrait; notch models report 44–50pt.
      setHug(iphone && inset >= 51 && window.matchMedia("(orientation: portrait)").matches);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("resize", measure);
      probe.remove();
    };
  }, []);
  return hug;
}

function IslandProgress() {
  const ratio = useProgressSelector((p) => (p.duration > 0 ? Math.round((p.currentTime / p.duration) * 300) / 300 : 0));
  const times = useProgressSelector((p) => `${formatTime(Math.floor(p.currentTime))}|${formatTime(p.duration)}`);
  const [cur, dur] = times.split("|");
  return (
    <div className="island__progress">
      <span className="tnum">{cur}</span>
      <div className="island__bar" aria-hidden>
        <div style={{ ["--ratio" as string]: ratio } as React.CSSProperties} />
      </div>
      <span className="tnum">{dur}</span>
    </div>
  );
}

function Bars({ playing }: { playing: boolean }) {
  return (
    <span className={`island__eq ${playing ? "is-playing" : ""}`} aria-hidden>
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}

/** The line being sung; the title fills intros and instrumental parts. */
function IslandLyric({ title }: { title: string }) {
  const { lyrics } = usePlayer();
  const active = useActiveLyricIndex();
  const text = (active >= 0 && lyrics[active]?.text.trim()) || title;
  return (
    <span key={`${active}-${text}`} className="island__lyric">
      {text}
    </span>
  );
}

export function DynamicIsland() {
  const {
    currentTrack,
    lyrics,
    isPlaying,
    togglePlay,
    nextTrack,
    prevTrack,
    islandToast,
    nowPlayingOpen,
    setNowPlayingOpen,
  } = usePlayer();
  const { prefs, isMobile, karaokeOpen } = useAppUI();
  const hug = useHugsHardwareIsland();
  const [expanded, setExpanded] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  const idle = useRef<ReturnType<typeof setTimeout> | null>(null);

  const enabled = prefs.island && isMobile && !nowPlayingOpen && !karaokeOpen;
  const mode: Mode = expanded ? "expanded" : islandToast ? "toast" : "compact";
  const visible = enabled && (Boolean(currentTrack) || Boolean(islandToast));
  const live = Boolean(currentTrack) && lyrics.length > 0;

  // Collapse after a few seconds without interaction, on outside tap, or on Escape.
  const armIdle = () => {
    if (idle.current) clearTimeout(idle.current);
    idle.current = setTimeout(() => setExpanded(false), 6000);
  };
  useEffect(() => {
    if (!expanded) return;
    armIdle();
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setExpanded(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setExpanded(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      if (idle.current) clearTimeout(idle.current);
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [expanded]);

  useEffect(() => {
    if (!enabled) setExpanded(false);
  }, [enabled]);

  // Floating pill needs room above the page content; the hugging one lives in the status bar area.
  useEffect(() => {
    const root = document.documentElement;
    if (visible && !hug) root.dataset.island = "float";
    else if (visible && live) root.dataset.island = "hug-live";
    else delete root.dataset.island;
    return () => {
      delete root.dataset.island;
    };
  }, [visible, hug, live]);

  // Swipe up on the expanded island to collapse it.
  const startY = useRef<number | null>(null);

  if (!visible) return null;

  return (
    <div
      ref={ref}
      className={`island island--${mode} ${hug ? "island--hug" : "island--float"} ${live ? "island--live" : ""}`}
      onPointerDown={(e) => {
        startY.current = e.clientY;
        if (expanded) armIdle();
      }}
      onPointerUp={(e) => {
        if (expanded && startY.current !== null && startY.current - e.clientY > 30) setExpanded(false);
        startY.current = null;
      }}
    >
      {mode === "toast" && (
        <div className="island__toast" role="status" aria-live="polite">
          <span className="island__check" aria-hidden>
            <Check size={14} strokeWidth={3} />
          </span>
          <span className="island__toast-text">{islandToast}</span>
        </div>
      )}

      {mode === "compact" && currentTrack && (
        <button
          className="island__compact"
          onClick={() => setExpanded(true)}
          aria-label={`Sedang diputar: ${currentTrack.title}, ${currentTrack.artist}. Ketuk untuk kontrol`}
          aria-expanded={false}
        >
          <Artwork src={currentTrack.thumbnail} className="island__art-sm" size={24} />
          {live ? <IslandLyric title={currentTrack.title} /> : <span className="island__spacer" />}
          <Bars playing={isPlaying} />
        </button>
      )}

      {mode === "expanded" && currentTrack && (
        <div className="island__expanded" role="region" aria-label="Kontrol pemutar">
          <div className="island__row">
            <button
              className="island__open"
              onClick={() => {
                setExpanded(false);
                setNowPlayingOpen(true);
              }}
              aria-label={`Buka pemutar layar penuh: ${currentTrack.title}`}
            >
              <Artwork src={currentTrack.thumbnail} className="island__art" size={48} />
              <span className="island__meta">
                <span className="island__title">{currentTrack.title}</span>
                <span className="island__artist">{currentTrack.artist}</span>
              </span>
            </button>
            <Bars playing={isPlaying} />
          </div>
          <IslandProgress />
          <div className="island__controls">
            <button className="island__btn" onClick={prevTrack} aria-label="Sebelumnya">
              <SkipBack size={24} fill="currentColor" />
            </button>
            <button className="island__btn island__btn--main" onClick={togglePlay} aria-label={isPlaying ? "Jeda" : "Putar"}>
              {isPlaying ? <Pause size={30} fill="currentColor" /> : <Play size={30} fill="currentColor" style={{ marginLeft: 3 }} />}
            </button>
            <button className="island__btn" onClick={nextTrack} aria-label="Berikutnya">
              <SkipForward size={24} fill="currentColor" />
            </button>
            <button
              className="island__btn island__btn--sm"
              onClick={() => {
                setExpanded(false);
                setNowPlayingOpen(true);
              }}
              aria-label="Layar penuh"
            >
              <Maximize2 size={18} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
