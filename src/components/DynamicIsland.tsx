"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Heart,
  Maximize2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
} from "lucide-react";
import { formatTime, usePlayer, useProgress } from "@/context/PlayerContext";

export function DynamicIsland() {
  const {
    currentTrack,
    isPlaying,
    isLoading,
    lyrics,
    lyricOffset,
    islandToast,
    playbackNotice,
    nowPlayingOpen,
    setNowPlayingOpen,
    togglePlay,
    nextTrack,
    prevTrack,
    seekTo,
    isFavorite,
    toggleFavorite,
  } = usePlayer();

  const { currentTime, duration } = useProgress();
  const [expanded, setExpanded] = useState(false);

  // Collapse automatically if fullscreen Now Playing opens
  useEffect(() => {
    if (nowPlayingOpen) setExpanded(false);
  }, [nowPlayingOpen]);

  const activeLyric = useMemo(() => {
    if (lyrics.length === 0) return null;
    const t = currentTime + lyricOffset;
    let found: string | null = null;
    for (let i = 0; i < lyrics.length; i++) {
      if (t >= lyrics[i].timeSec - 0.15) found = lyrics[i].text;
      else break;
    }
    return found;
  }, [currentTime, lyricOffset, lyrics]);

  if (nowPlayingOpen) return null;

  const hasTrack = Boolean(currentTrack);
  const fav = currentTrack ? isFavorite(currentTrack.id) : false;
  const notice = islandToast || playbackNotice;

  return (
    <>
      {expanded && (
        <div
          className="di-backdrop"
          onClick={() => setExpanded(false)}
          aria-hidden="true"
        />
      )}

      <div className="di-anchor">
        <div
          className={`di-pill ${expanded ? "expanded" : hasTrack || notice ? "live" : "idle"}`}
          onClick={() => {
            if (!expanded && hasTrack) setExpanded(true);
          }}
          role={hasTrack ? "button" : undefined}
          tabIndex={hasTrack ? 0 : undefined}
          aria-label={expanded ? "Dynamic Island Expanded" : "Dynamic Island"}
        >
          {/* COMPACT IDLE STATE */}
          {!expanded && !hasTrack && !notice && (
            <div className="di-idle-inner">
              <span className="di-dot" />
              <span className="di-idle-brand">DitsLys</span>
              <span className="di-cam" aria-hidden="true" />
            </div>
          )}

          {/* COMPACT TOAST-ONLY STATE (no track) */}
          {!expanded && !hasTrack && notice && (
            <div className="di-live-inner">
              <span className="di-dot" />
              <span className="di-compact-text">{notice}</span>
            </div>
          )}

          {/* COMPACT LIVE MUSIC ACTIVITY STATE */}
          {!expanded && hasTrack && currentTrack && (
            <div className="di-live-inner">
              <img
                src={currentTrack.thumbnail}
                alt={currentTrack.title}
                className="di-mini-art"
              />
              <span className="di-compact-text">
                {notice || (isPlaying && activeLyric ? `♪ ${activeLyric}` : currentTrack.title)}
              </span>
              <div
                className={`di-wave ${isPlaying && !isLoading ? "playing" : ""}`}
                aria-hidden="true"
              >
                <span />
                <span />
                <span />
                <span />
              </div>
            </div>
          )}

          {/* EXPANDED DYNAMIC ISLAND LIVE ACTIVITY */}
          {expanded && currentTrack && (
            <div className="di-exp-inner" onClick={(e) => e.stopPropagation()}>
              <div className="di-exp-top">
                <img
                  src={currentTrack.thumbnail}
                  alt={currentTrack.title}
                  className="di-exp-art"
                  onClick={() => {
                    setExpanded(false);
                    setNowPlayingOpen(true);
                  }}
                />
                <div className="di-exp-meta">
                  <div className="di-exp-title">{currentTrack.title}</div>
                  <div className="di-exp-artist">
                    {notice || currentTrack.artist}
                  </div>
                </div>
                <div
                  className={`di-wave lg ${isPlaying && !isLoading ? "playing" : ""}`}
                  aria-hidden="true"
                >
                  <span />
                  <span />
                  <span />
                  <span />
                </div>
              </div>

              {activeLyric && (
                <div className="di-exp-lyric">♪ {activeLyric}</div>
              )}

              <div className="di-exp-scrubber">
                <span className="di-time">{formatTime(currentTime)}</span>
                <input
                  type="range"
                  className="di-range"
                  min={0}
                  max={duration || 100}
                  step={0.5}
                  value={Math.min(currentTime, duration || 100)}
                  onChange={(e) => seekTo(Number(e.target.value))}
                  aria-label="Seek"
                />
                <span className="di-time">
                  -{formatTime(Math.max(0, (duration || 0) - currentTime))}
                </span>
              </div>

              <div className="di-exp-controls">
                <button
                  className="di-ctrl"
                  onClick={() => toggleFavorite(currentTrack)}
                  aria-label="Favorite"
                  style={{ color: fav ? "#ff4d6d" : "rgba(255,255,255,0.75)" }}
                >
                  <Heart size={18} fill={fav ? "currentColor" : "none"} />
                </button>
                <button className="di-ctrl" onClick={prevTrack} aria-label="Previous">
                  <SkipBack size={21} fill="currentColor" />
                </button>
                <button
                  className="di-ctrl play"
                  onClick={togglePlay}
                  aria-label={isPlaying ? "Pause" : "Play"}
                >
                  {isPlaying ? (
                    <Pause size={21} fill="currentColor" />
                  ) : (
                    <Play size={21} fill="currentColor" style={{ marginLeft: 2 }} />
                  )}
                </button>
                <button className="di-ctrl" onClick={nextTrack} aria-label="Next">
                  <SkipForward size={21} fill="currentColor" />
                </button>
                <button
                  className="di-ctrl"
                  onClick={() => {
                    setExpanded(false);
                    setNowPlayingOpen(true);
                  }}
                  aria-label="Buka Now Playing"
                >
                  <Maximize2 size={17} />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
