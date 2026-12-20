"use client";

import React, { useMemo, useState } from "react";
import { Heart, ListMusic, Pause, Play, Search, Shuffle } from "lucide-react";
import { usePlayer } from "@/context/PlayerContext";
import { shuffled } from "@/lib/music";
import type { Track } from "@/types/music";
import { Artwork } from "../ui/Artwork";

/** 2×2 mosaic from the first four distinct covers, like a real playlist cover. */
export function PlaylistCover({ tracks, className, size }: { tracks: Track[]; className: string; size?: number }) {
  const covers = Array.from(new Set(tracks.map((t) => t.thumbnail).filter(Boolean))).slice(0, 4);
  if (covers.length < 4) {
    return <Artwork src={covers[0]} kind="playlist" className={className} size={size} iconSize={48} eager />;
  }
  return (
    <div
      className={className}
      style={{ display: "grid", gridTemplateColumns: "1fr 1fr", overflow: "hidden", width: size, height: size }}
      role="img"
      aria-label="Sampul playlist"
    >
      {covers.map((c) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={c} src={c} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} loading="lazy" />
      ))}
    </div>
  );
}

export function LikedCover({ className }: { className: string }) {
  return (
    <div className={`${className} is-liked`} aria-hidden>
      <Heart size={72} fill="currentColor" />
    </div>
  );
}

export function Hero({
  art,
  kind,
  title,
  sub,
  desc,
  onTitleClick,
}: {
  art: React.ReactNode;
  kind: string;
  title: string;
  sub?: React.ReactNode;
  desc?: string;
  onTitleClick?: () => void;
}) {
  return (
    <div className="hero">
      {art}
      <div className="hero__meta">
        <div className="hero__kind">{kind}</div>
        {onTitleClick ? (
          <h1 className="hero__title">
            <button onClick={onTitleClick} style={{ textAlign: "inherit", font: "inherit", letterSpacing: "inherit" }} title="Ubah nama">
              {title}
            </button>
          </h1>
        ) : (
          <h1 className="hero__title">{title}</h1>
        )}
        {sub && <div className="hero__sub">{sub}</div>}
        {desc && <p className="hero__desc">{desc}</p>}
      </div>
    </div>
  );
}

/** Big play + shuffle for any list of tracks. Pauses if this list is already playing. */
export function PlayActions({ tracks, label, children }: { tracks: Track[]; label: string; children?: React.ReactNode }) {
  const { currentTrack, isPlaying, playTrack, togglePlay, shuffle, toggleShuffle } = usePlayer();
  const playingHere = Boolean(currentTrack && tracks.some((t) => t.id === currentTrack.id));
  return (
    <div className="actionbar">
      <button
        className="play-btn play-btn--lg"
        disabled={!tracks.length}
        onClick={() => {
          if (playingHere) togglePlay();
          else if (tracks[0]) playTrack(shuffle ? shuffled(tracks)[0] : tracks[0], tracks);
        }}
        aria-label={playingHere && isPlaying ? `Jeda ${label}` : `Putar ${label}`}
      >
        {playingHere && isPlaying ? <Pause size={24} fill="currentColor" /> : <Play size={24} fill="currentColor" style={{ marginLeft: 3 }} />}
      </button>
      <button
        className={`icon-btn icon-dot ${shuffle ? "is-on" : ""}`}
        style={{ width: 48, height: 48 }}
        onClick={toggleShuffle}
        aria-pressed={shuffle}
        aria-label={`Acak ${label}`}
        title="Acak"
        disabled={!tracks.length}
      >
        <Shuffle size={24} />
      </button>
      {children}
    </div>
  );
}

/** Filter a track list by title/artist/album. Returns the input element and the filtered list. */
export function useTrackFilter(tracks: Track[]) {
  const [q, setQ] = useState("");
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return tracks;
    return tracks.filter(
      (t) => t.title.toLowerCase().includes(s) || t.artist.toLowerCase().includes(s) || (t.album || "").toLowerCase().includes(s)
    );
  }, [tracks, q]);
  const input = (
    <label className="search-field" style={{ height: 36, maxWidth: 260, flex: "1 1 180px" }}>
      <Search size={16} aria-hidden />
      <span className="sr-only">Cari di daftar ini</span>
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari di daftar ini" style={{ fontSize: 16 }} />
    </label>
  );
  return { q, filtered, input };
}

export function NoTracks({ text }: { text: string }) {
  return (
    <div className="state">
      <div className="state__icon">
        <ListMusic size={32} aria-hidden />
      </div>
      <p className="state__body">{text}</p>
    </div>
  );
}
