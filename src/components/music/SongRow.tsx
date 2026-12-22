"use client";

import React, { memo } from "react";
import { Clock3, GripVertical, Heart, MoreHorizontal, Pause, Play } from "lucide-react";
import { usePlayer } from "@/context/PlayerContext";
import { formatDuration } from "@/lib/music";
import { isAudius } from "@/lib/source";
import type { Track } from "@/types/music";
import { useAppUI } from "../AppUI";
import { Artwork } from "../ui/Artwork";
import { Eq } from "../ui/States";

export function highlight(text: string, query?: string): React.ReactNode {
  const q = query?.trim();
  if (!q || q.length < 2) return text;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx < 0) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="mark">{text.slice(idx, idx + q.length)}</mark>
      {text.slice(idx + q.length)}
    </>
  );
}

export function TrackListHeader({ showIndex = true, showAlbum }: { showIndex?: boolean; showAlbum?: boolean }) {
  return (
    <div className="tracklist__head" aria-hidden="true">
      {showIndex && <span style={{ textAlign: "center" }}>#</span>}
      <span>Judul</span>
      {showAlbum && <span className="col-album">Album</span>}
      <span style={{ display: "flex", justifyContent: "flex-end", paddingRight: 44 }}>
        <Clock3 size={16} aria-label="Durasi" />
      </span>
    </div>
  );
}

type DragProps = {
  onDragStart: (e: React.DragEvent) => void;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: (e: React.DragEvent) => void;
  onDragEnd: () => void;
  isDragging: boolean;
  isDropTarget: boolean;
};

export const SongRow = memo(function SongRow({
  track,
  index,
  list,
  showIndex = true,
  showAlbum,
  query,
  playlistId,
  drag,
  subtitle,
  endSlot,
}: {
  track: Track;
  index: number;
  /** Tracks that become the queue when this row is played. */
  list: Track[];
  showIndex?: boolean;
  showAlbum?: boolean;
  query?: string;
  playlistId?: string;
  drag?: DragProps;
  subtitle?: React.ReactNode;
  /** Replaces the like / duration / menu controls (used in reorder mode). */
  endSlot?: React.ReactNode;
}) {
  const { currentTrack, isPlaying, playTrack, togglePlay, isFavorite, toggleFavorite } = usePlayer();
  const { openMenu } = useAppUI();
  const isCurrent = currentTrack?.id === track.id;
  const fav = isFavorite(track.id);
  const duration = formatDuration(track);

  const onPlay = () => {
    if (isCurrent) togglePlay();
    else playTrack(track, list);
  };

  return (
    <div
      className={`row ${isCurrent ? "is-current" : ""} ${drag?.isDragging ? "is-dragging" : ""} ${
        drag?.isDropTarget ? "is-drop-target" : ""
      }`}
      role="listitem"
      onContextMenu={(e) => {
        e.preventDefault();
        openMenu({ kind: "track", track, playlistId }, { x: e.clientX, y: e.clientY });
      }}
      draggable={Boolean(drag)}
      onDragStart={drag?.onDragStart}
      onDragOver={drag?.onDragOver}
      onDrop={drag?.onDrop}
      onDragEnd={drag?.onDragEnd}
    >
      <button
        className="row__hit"
        onClick={onPlay}
        aria-label={
          isCurrent && isPlaying ? `Jeda ${track.title}` : `Putar ${track.title} oleh ${track.artist}`
        }
      />
      {showIndex && (
        <span className="row__index" aria-hidden>
          {isCurrent ? (
            <span className="row__index-num">
              <Eq playing={isPlaying} />
            </span>
          ) : (
            <span className="row__index-num">{index + 1}</span>
          )}
          <span className="row__index-play">
            {isCurrent && isPlaying ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
          </span>
        </span>
      )}

      <div className="row__main">
        {drag && <GripVertical size={16} className="hide-sm" style={{ color: "var(--text-3)", flexShrink: 0 }} aria-hidden />}
        <Artwork src={track.thumbnail} className="row__art" size={40} />
        <div className="row__text">
          <div className="row__title">
            <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{highlight(track.title, query)}</span>
            {track.isExplicit && (
              <span className="explicit" aria-label="Eksplisit">
                E
              </span>
            )}
          </div>
          <div className="row__sub">{subtitle ?? highlight(track.artist, query)}
            {isAudius(track.id) && " • Audius"}
          </div>
        </div>
      </div>

      {showAlbum && <div className="row__album">{track.album || ""}</div>}

      {endSlot ? (
        <div className="row__end">{endSlot}</div>
      ) : (
      <div className="row__end">
        <button
          className={`icon-btn icon-btn--sm row__reveal hide-sm-row ${fav ? "is-on" : ""}`}
          onClick={() => toggleFavorite(track)}
          aria-label={fav ? `Hapus ${track.title} dari Lagu yang Disukai` : `Simpan ${track.title} ke Lagu yang Disukai`}
          aria-pressed={fav}
        >
          <Heart size={16} fill={fav ? "currentColor" : "none"} />
        </button>
        <span className="tnum">{duration}</span>
        <button
          className="icon-btn icon-btn--sm row__reveal"
          onClick={(e) => openMenu({ kind: "track", track, playlistId }, e.currentTarget)}
          aria-label={`Pilihan lain untuk ${track.title}`}
          aria-haspopup="menu"
        >
          <MoreHorizontal size={18} />
        </button>
      </div>
      )}
    </div>
  );
});

export function TrackList({
  tracks,
  showIndex = true,
  showAlbum,
  showHeader,
  query,
  playlistId,
  label,
}: {
  tracks: Track[];
  showIndex?: boolean;
  showAlbum?: boolean;
  showHeader?: boolean;
  query?: string;
  playlistId?: string;
  label?: string;
}) {
  const cls = `tracklist ${showAlbum ? "has-album" : ""} ${showIndex ? "" : "no-index"}`;
  return (
    <div className={cls}>
      {showHeader && <TrackListHeader showIndex={showIndex} showAlbum={showAlbum} />}
      <div role="list" aria-label={label}>
        {tracks.map((t, i) => (
          <SongRow
            key={`${t.id}-${i}`}
            track={t}
            index={i}
            list={tracks}
            showIndex={showIndex}
            showAlbum={showAlbum}
            query={query}
            playlistId={playlistId}
          />
        ))}
      </div>
    </div>
  );
}
