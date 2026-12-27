"use client";

import React, { useRef } from "react";
import { ListMusic, Maximize2, X } from "lucide-react";
import { isLocal } from "@/lib/localMusic";
import { usePlayer } from "@/context/PlayerContext";
import { useResource } from "@/lib/api";
import { useRouter } from "@/lib/router";
import { isPlayable, shelfItemToTrack } from "@/lib/music";
import type { Shelf } from "@/types/music";
import { useAppUI } from "../AppUI";
import { Artwork } from "../ui/Artwork";
import { EmptyState } from "../ui/States";
import { LyricsView, useActiveLyricIndex } from "../player/LyricsView";
import { QueueView } from "../player/QueueView";
import { LikeButton } from "../player/PlayerParts";
import { SongRow } from "../music/SongRow";

function LyricPreview({ onOpen }: { onOpen: () => void }) {
  const { lyrics } = usePlayer();
  const active = useActiveLyricIndex();
  if (!lyrics.length) return null;
  const start = Math.max(0, active);
  const lines = lyrics.slice(start, start + 3);
  return (
    <div className="rpanel__card">
      <div className="section__head" style={{ marginBottom: 8 }}>
        <h3 className="rpanel__card-title" style={{ margin: 0 }}>
          Lirik
        </h3>
        <button className="link-btn" onClick={onOpen}>
          Lihat semua
        </button>
      </div>
      {lines.map((l, i) => (
        <p
          key={`${l.timeSec}-${i}`}
          style={{
            fontWeight: 800,
            fontSize: "var(--fs-16)",
            color: i === 0 && active >= 0 ? "var(--text)" : "var(--text-3)",
            marginBottom: 4,
          }}
        >
          {l.text || "♪"}
        </p>
      ))}
    </div>
  );
}

function RelatedSongs({ videoId }: { videoId: string }) {
  const res = useResource<{ shelves: Shelf[] }>(isLocal(videoId) ? null : `/api/related?videoId=${encodeURIComponent(videoId)}`, 10 * 60_000);
  const items = (res.data?.shelves || []).flatMap((s) => s.items).filter(isPlayable).slice(0, 6);
  if (!items.length) return null;
  const tracks = items.map(shelfItemToTrack);
  return (
    <div className="rpanel__card" style={{ padding: "16px 8px" }}>
      <h3 className="rpanel__card-title" style={{ padding: "0 8px" }}>
        Lagu terkait
      </h3>
      <div className="tracklist no-index" style={{ ["--row-cols" as string]: "minmax(0,1fr) auto" }}>
        {tracks.map((t, i) => (
          <SongRow key={t.id} track={t} index={i} list={tracks} showIndex={false} />
        ))}
      </div>
    </div>
  );
}

function NowPlayingPanel() {
  const { currentTrack, radioQueue, queue } = usePlayer();
  const { togglePanel } = useAppUI();
  const { navigate } = useRouter();
  if (!currentTrack) {
    return <EmptyState title="Belum ada yang diputar" body="Pilih lagu dan detailnya akan muncul di sini." />;
  }
  const nextUp = queue[0] || radioQueue[0];
  return (
    <>
      <Artwork src={currentTrack.thumbnail} alt={`Sampul ${currentTrack.title}`} className="rpanel__art" iconSize={48} />
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <div style={{ minWidth: 0, flex: 1 }}>
          <h3 style={{ fontSize: "var(--fs-20)", fontWeight: 800, lineHeight: 1.25 }}>{currentTrack.title}</h3>
          {currentTrack.artistId ? (
            <button
              className="link-btn"
              style={{ padding: 0, fontSize: "var(--fs-14)", fontWeight: 600 }}
              onClick={() => navigate({ name: "browse", id: currentTrack.artistId! })}
            >
              {currentTrack.artist}
            </button>
          ) : (
            <p style={{ color: "var(--text-2)" }}>{currentTrack.artist}</p>
          )}
        </div>
        <LikeButton />
      </div>

      <LyricPreview onOpen={() => togglePanel("lyrics")} />

      {nextUp && (
        <div className="rpanel__card" style={{ padding: "16px 8px" }}>
          <div className="section__head" style={{ marginBottom: 4, padding: "0 8px" }}>
            <h3 className="rpanel__card-title" style={{ margin: 0 }}>
              Berikutnya
            </h3>
            <button className="link-btn" onClick={() => togglePanel("queue")}>
              Buka antrean
            </button>
          </div>
          <div className="tracklist no-index" style={{ ["--row-cols" as string]: "minmax(0,1fr) auto" }}>
            <SongRow track={nextUp} index={0} list={queue.length ? queue : radioQueue} showIndex={false} />
          </div>
        </div>
      )}

      <RelatedSongs videoId={currentTrack.id} />
    </>
  );
}

const TITLES = { nowplaying: "Sedang diputar", lyrics: "Lirik", queue: "Antrean" } as const;

export function RightPanel() {
  const { panel, closePanel } = useAppUI();
  const { currentTrack, queue, setNowPlayingOpen, openNowPlayingTab } = usePlayer();
  const bodyRef = useRef<HTMLDivElement | null>(null);
  if (!panel) return null;

  return (
    <aside className="rpanel panel" aria-label={TITLES[panel]}>
      <div className="rpanel__head">
        <h2 className="rpanel__title">{panel === "nowplaying" && currentTrack ? currentTrack.album || TITLES[panel] : TITLES[panel]}</h2>
        {panel === "lyrics" && currentTrack && (
          <button className="icon-btn icon-btn--sm" onClick={() => openNowPlayingTab("lyrics")} aria-label="Lirik layar penuh">
            <Maximize2 size={16} />
          </button>
        )}
        {panel === "nowplaying" && currentTrack && (
          <button className="icon-btn icon-btn--sm" onClick={() => setNowPlayingOpen(true)} aria-label="Layar penuh">
            <Maximize2 size={16} />
          </button>
        )}
        <button className="icon-btn icon-btn--sm" onClick={closePanel} aria-label="Tutup panel">
          <X size={18} />
        </button>
      </div>
      <div className="rpanel__body" ref={bodyRef}>
        {panel === "nowplaying" && <NowPlayingPanel />}
        {panel === "lyrics" &&
          (currentTrack ? (
            <LyricsView scrollRef={bodyRef} />
          ) : (
            <EmptyState title="Belum ada yang diputar" body="Lirik muncul di sini saat lagu diputar." />
          ))}
        {panel === "queue" &&
          (currentTrack || queue.length > 0 ? (
            <QueueView />
          ) : (
            <EmptyState icon={<ListMusic size={32} />} title="Antrean kosong" body="Putar lagu atau tambahkan lagu ke antrean dari menu lagu." />
          ))}
      </div>
    </aside>
  );
}
