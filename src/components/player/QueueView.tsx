"use client";

import React, { useState } from "react";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import { usePlayer } from "@/context/PlayerContext";
import type { Track } from "@/types/music";
import { Artwork } from "../ui/Artwork";
import { Eq } from "../ui/States";
import { SongRow } from "../music/SongRow";

function QueueItem({
  track,
  index,
  total,
  onPlay,
  dragging,
  over,
  dragHandlers,
}: {
  track: Track;
  index: number;
  total: number;
  onPlay: () => void;
  dragging: boolean;
  over: boolean;
  dragHandlers: Pick<React.HTMLAttributes<HTMLDivElement>, "onDragStart" | "onDragOver" | "onDrop" | "onDragEnd">;
}) {
  const { moveQueueItem, removeFromQueue } = usePlayer();
  return (
    <div
      className={`row ${dragging ? "is-dragging" : ""} ${over ? "is-drop-target" : ""}`}
      style={{ ["--row-cols" as string]: "minmax(0,1fr) auto", padding: "4px 8px" }}
      draggable
      {...dragHandlers}
    >
      <button className="row__hit" onClick={onPlay} aria-label={`Putar ${track.title}`} />
      <div className="row__main">
        <Artwork src={track.thumbnail} className="row__art" size={40} />
        <div className="row__text">
          <div className="row__title" style={{ fontSize: "var(--fs-14)" }}>
            {track.title}
          </div>
          <div className="row__sub">{track.artist}</div>
        </div>
      </div>
      <div className="row__end">
        <button
          className="icon-btn icon-btn--sm row__reveal"
          onClick={() => moveQueueItem(index, index - 1)}
          disabled={index === 0}
          aria-label={`Naikkan ${track.title}`}
        >
          <ChevronUp size={16} />
        </button>
        <button
          className="icon-btn icon-btn--sm row__reveal"
          onClick={() => moveQueueItem(index, index + 1)}
          disabled={index === total - 1}
          aria-label={`Turunkan ${track.title}`}
        >
          <ChevronDown size={16} />
        </button>
        <button
          className="icon-btn icon-btn--sm row__reveal"
          onClick={() => removeFromQueue(index)}
          aria-label={`Hapus ${track.title} dari antrean`}
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
}

export function QueueView() {
  const { currentTrack, isPlaying, queue, radioQueue, autoplay, playTrack, clearQueue, moveQueueItem } = usePlayer();
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);

  return (
    <div>
      {currentTrack && (
        <section style={{ marginBottom: 24 }}>
          <h3 className="rpanel__card-title" style={{ fontSize: "var(--fs-16)" }}>
            Sedang diputar
          </h3>
          <div className="row is-current" style={{ ["--row-cols" as string]: "minmax(0,1fr) auto", padding: "4px 8px" }}>
            <div className="row__main">
              <Artwork src={currentTrack.thumbnail} className="row__art" size={40} />
              <div className="row__text">
                <div className="row__title" style={{ fontSize: "var(--fs-14)" }}>
                  {currentTrack.title}
                </div>
                <div className="row__sub">{currentTrack.artist}</div>
              </div>
            </div>
            <div className="row__end">
              <Eq playing={isPlaying} />
            </div>
          </div>
        </section>
      )}

      <section style={{ marginBottom: 24 }}>
        <div className="section__head" style={{ marginBottom: 4 }}>
          <h3 className="rpanel__card-title" style={{ fontSize: "var(--fs-16)", margin: 0 }}>
            Berikutnya di antrean
          </h3>
          {queue.length > 0 && (
            <button className="link-btn" onClick={clearQueue}>
              Kosongkan
            </button>
          )}
        </div>
        {queue.length === 0 ? (
          <p style={{ color: "var(--text-2)", fontSize: "var(--fs-13)" }}>
            Antrean kosong. Pilih “Tambahkan ke antrean” dari menu lagu mana pun.
          </p>
        ) : (
          <div>
            {queue.map((t, i) => (
              <QueueItem
                key={`${t.id}-${i}`}
                track={t}
                index={i}
                total={queue.length}
                onPlay={() => playTrack(t, queue.slice(i))}
                dragging={dragFrom === i}
                over={dragOver === i && dragFrom !== i}
                dragHandlers={{
                  onDragStart: (e) => {
                    setDragFrom(i);
                    e.dataTransfer.effectAllowed = "move";
                  },
                  onDragOver: (e) => {
                    e.preventDefault();
                    setDragOver(i);
                  },
                  onDrop: (e) => {
                    e.preventDefault();
                    if (dragFrom !== null && dragFrom !== i) moveQueueItem(dragFrom, i);
                    setDragFrom(null);
                    setDragOver(null);
                  },
                  onDragEnd: () => {
                    setDragFrom(null);
                    setDragOver(null);
                  },
                }}
              />
            ))}
          </div>
        )}
      </section>

      {radioQueue.length > 0 && (
        <section>
          <h3 className="rpanel__card-title" style={{ fontSize: "var(--fs-16)" }}>
            Berikutnya dari radio
          </h3>
          {!autoplay && (
            <p style={{ color: "var(--text-2)", fontSize: "var(--fs-13)", marginBottom: 8 }}>
              Putar otomatis sedang mati, jadi lagu radio tidak diputar setelah antrean habis.
            </p>
          )}
          <div className="tracklist no-index" style={{ ["--row-cols" as string]: "minmax(0,1fr) auto" }}>
            {radioQueue.slice(0, 25).map((t, i) => (
              <SongRow key={`${t.id}-r${i}`} track={t} index={i} list={radioQueue.slice(i)} showIndex={false} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
