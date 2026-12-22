"use client";

import React from "react";
import { PictureInPicture2, SkipForward } from "lucide-react";
import { usePlayer, useProgressSelector } from "@/context/PlayerContext";
import { useArtworkColor } from "@/lib/color";
import { Artwork } from "./ui/Artwork";
import { usePip } from "./player/FloatingPlayer";
import { LikeButton, PlayPauseButton } from "./player/PlayerParts";

function MiniProgress() {
  // Re-renders at most ~200 times per song instead of every 100ms tick.
  const ratio = useProgressSelector((p) => (p.duration > 0 ? Math.round((p.currentTime / p.duration) * 200) / 200 : 0));
  return (
    <div className="miniplayer__progress" aria-hidden>
      <div style={{ ["--ratio" as string]: ratio } as React.CSSProperties} />
    </div>
  );
}

/** Mobile mini player, sits above the bottom navigation. Tap opens the fullscreen player. */
export function MiniPlayer() {
  const { currentTrack, playbackNotice, setNowPlayingOpen, nextTrack } = usePlayer();
  const pip = usePip();
  const tint = useArtworkColor(currentTrack?.thumbnail);
  if (!currentTrack) return null;

  return (
    <div
      className="miniplayer"
      style={{ ["--art-tint" as string]: tint } as React.CSSProperties}
      role="region"
      aria-label="Pemutar mini"
    >
      <div className="miniplayer__inner">
        <button
          className="miniplayer__open"
          onClick={() => setNowPlayingOpen(true)}
        >
          <Artwork src={currentTrack.thumbnail} className="miniplayer__art" size={44} />
          <span className="miniplayer__meta">
            <span className="miniplayer__title" style={{ display: "block" }}>
              {currentTrack.title}
            </span>
            <span
              className="miniplayer__artist"
              style={{ display: "block", color: playbackNotice ? "var(--accent)" : undefined }}
              aria-live="polite"
            >
              {playbackNotice || currentTrack.artist}
            </span>
          </span>
          <span className="sr-only">Buka pemutar</span>
        </button>
        {pip.mode === "none" ? (
          <LikeButton size={20} />
        ) : (
          <button
            className={`icon-btn ${pip.active ? "is-on" : ""}`}
            onClick={() => (pip.active ? pip.close() : pip.open())}
            aria-pressed={pip.active}
            aria-label="Pemutar mengambang"
            title="Pemutar mengambang"
          >
            <PictureInPicture2 size={20} />
          </button>
        )}
        <PlayPauseButton size={22} className="icon-btn" />
        <button className="icon-btn" onClick={nextTrack} aria-label="Berikutnya">
          <SkipForward size={22} fill="currentColor" />
        </button>
      </div>
      <MiniProgress />
    </div>
  );
}
