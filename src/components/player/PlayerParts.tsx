"use client";

import React, { useState } from "react";
import {
  Heart,
  Loader2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume1,
  Volume2,
  VolumeX,
} from "lucide-react";
import { formatTime, usePlayer, useProgressSelector } from "@/context/PlayerContext";
import { Slider } from "../ui/Slider";

export function PlayPauseButton({ size = 20, className = "play-btn" }: { size?: number; className?: string }) {
  const { isPlaying, isLoading, togglePlay, currentTrack } = usePlayer();
  return (
    <button
      className={className}
      onClick={togglePlay}
      disabled={!currentTrack}
      aria-label={isPlaying ? "Jeda" : "Putar"}
      title={isPlaying ? "Jeda (Spasi)" : "Putar (Spasi)"}
    >
      {isLoading ? (
        <Loader2 size={size} className="spin" aria-hidden />
      ) : isPlaying ? (
        <Pause size={size} fill="currentColor" aria-hidden />
      ) : (
        <Play size={size} fill="currentColor" style={{ marginLeft: size / 10 }} aria-hidden />
      )}
    </button>
  );
}

export function ShuffleButton({ size = 18 }: { size?: number }) {
  const { shuffle, toggleShuffle } = usePlayer();
  return (
    <button
      className={`icon-btn icon-dot ${shuffle ? "is-on" : ""}`}
      onClick={toggleShuffle}
      aria-pressed={shuffle}
      aria-label="Acak"
      title={shuffle ? "Matikan acak (S)" : "Aktifkan acak (S)"}
    >
      <Shuffle size={size} />
    </button>
  );
}

export function RepeatButton({ size = 18 }: { size?: number }) {
  const { repeat, cycleRepeat } = usePlayer();
  const label = repeat === "off" ? "Ulangi: mati" : repeat === "all" ? "Ulangi: semua" : "Ulangi: satu lagu";
  return (
    <button
      className={`icon-btn icon-dot ${repeat !== "off" ? "is-on" : ""}`}
      onClick={cycleRepeat}
      aria-label={label}
      title={`${label} (R)`}
    >
      {repeat === "one" ? <Repeat1 size={size} /> : <Repeat size={size} />}
    </button>
  );
}

export function PrevButton({ size = 20 }: { size?: number }) {
  const { prevTrack, currentTrack } = usePlayer();
  return (
    <button className="icon-btn" onClick={prevTrack} disabled={!currentTrack} aria-label="Sebelumnya" title="Sebelumnya (Shift+←)">
      <SkipBack size={size} fill="currentColor" />
    </button>
  );
}

export function NextButton({ size = 20 }: { size?: number }) {
  const { nextTrack, currentTrack } = usePlayer();
  return (
    <button className="icon-btn" onClick={nextTrack} disabled={!currentTrack} aria-label="Berikutnya" title="Berikutnya (Shift+→)">
      <SkipForward size={size} fill="currentColor" />
    </button>
  );
}

export function LikeButton({ size = 18 }: { size?: number }) {
  const { currentTrack, isFavorite, toggleFavorite } = usePlayer();
  if (!currentTrack) return null;
  const fav = isFavorite(currentTrack.id);
  return (
    <button
      className={`icon-btn ${fav ? "is-on" : ""}`}
      onClick={() => toggleFavorite(currentTrack)}
      aria-pressed={fav}
      aria-label={fav ? "Hapus dari Lagu yang Disukai" : "Simpan ke Lagu yang Disukai"}
      title={fav ? "Hapus dari Lagu yang Disukai (L)" : "Simpan ke Lagu yang Disukai (L)"}
    >
      <Heart size={size} fill={fav ? "currentColor" : "none"} />
    </button>
  );
}

/** Seek bar + timestamps. Subscribes to progress so only this re-renders while playing. */
export function SeekBar({ large }: { large?: boolean }) {
  // Quantised to 0.25s: smooth on screen, but 4 renders/s instead of 10.
  const currentTime = useProgressSelector((p) => Math.floor(p.currentTime * 4) / 4);
  const duration = useProgressSelector((p) => p.duration);
  const { seekTo, currentTrack } = usePlayer();
  const [preview, setPreview] = useState<number | null>(null);
  const shown = preview ?? currentTime;
  const dur = duration || 0;

  const slider = (
    <Slider
      value={Math.min(currentTime, dur || currentTime)}
      max={dur}
      step={5}
      bigStep={30}
      label="Posisi lagu"
      valueText={(v) => `${formatTime(v)} dari ${formatTime(dur)}`}
      onCommit={seekTo}
      onPreview={setPreview}
      disabled={!currentTrack || dur <= 0}
      className={large ? "slider--lg" : ""}
    />
  );

  if (large) {
    return (
      <div className="fs__seek">
        {slider}
        <div className="fs__times tnum" aria-hidden>
          <span>{formatTime(shown)}</span>
          <span>-{formatTime(Math.max(0, dur - shown))}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="seek">
      <span className="tnum" aria-hidden>
        {formatTime(shown)}
      </span>
      {slider}
      <span className="tnum" aria-hidden>
        {formatTime(dur)}
      </span>
    </div>
  );
}

export function VolumeControl() {
  const { volume, muted, setVolume, toggleMute } = usePlayer();
  const effective = muted ? 0 : volume;
  const Icon = effective === 0 ? VolumeX : effective < 50 ? Volume1 : Volume2;
  return (
    <div className="volume">
      <button
        className="icon-btn icon-btn--sm"
        onClick={toggleMute}
        aria-label={muted ? "Bunyikan" : "Bisukan"}
        aria-pressed={muted}
        title={muted ? "Bunyikan (M)" : "Bisukan (M)"}
      >
        <Icon size={18} />
      </button>
      <Slider
        value={effective}
        max={100}
        step={5}
        bigStep={20}
        label="Volume"
        valueText={(v) => `${Math.round(v)}%`}
        onCommit={setVolume}
        onPreview={(v) => {
          if (v !== null) setVolume(v);
        }}
      />
    </div>
  );
}
