"use client";

import React, { memo, useCallback, useState } from "react";
import { Loader2, Pause, Play } from "lucide-react";
import { usePlayer } from "@/context/PlayerContext";
import { getJSON } from "@/lib/api";
import { cleanSubtitle, isPlayable, shelfItemToTrack, shelfTracks } from "@/lib/music";
import { useRouter } from "@/lib/router";
import type { BrowseDetail, Shelf, ShelfItem } from "@/types/music";
import { useAppUI } from "../AppUI";
import { Artwork } from "../ui/Artwork";

/** Plays an album / playlist / artist straight from its card using /api/browse. */
export function usePlayCollection() {
  const { playTrack, showIslandToast } = usePlayer();
  const [busyId, setBusyId] = useState<string | null>(null);
  const play = useCallback(
    async (id: string) => {
      setBusyId(id);
      try {
        const d = await getJSON<BrowseDetail>(`/api/browse?id=${encodeURIComponent(id)}`, { ttlMs: 10 * 60_000 });
        if (d.tracks?.length) playTrack(d.tracks[0], d.tracks);
        else showIslandToast("Tidak ada lagu yang bisa diputar di sini");
      } catch {
        showIslandToast("Gagal memuat lagu. Coba lagi.");
      } finally {
        setBusyId(null);
      }
    },
    [playTrack, showIslandToast]
  );
  return { play, busyId };
}

export type CardData = {
  id: string;
  type: ShelfItem["type"];
  title: string;
  subtitle: string;
  thumbnail: string;
};

/**
 * One card for songs, albums, artists and playlists (SongCard / AlbumCard /
 * ArtistCard / PlaylistCard are the `type` variants). The whole card opens or
 * plays; the round button plays without navigating.
 */
export const MediaCard = memo(function MediaCard({
  item,
  onOpen,
  onPlay,
  isCurrent,
  isPlaying,
  busy,
  onMenu,
}: {
  item: CardData;
  onOpen: () => void;
  onPlay: () => void;
  isCurrent?: boolean;
  isPlaying?: boolean;
  busy?: boolean;
  onMenu?: (e: React.MouseEvent) => void;
}) {
  const round = item.type === "artist";
  const playable = item.type === "song" || item.type === "video";
  const kind = item.type;
  return (
    <div className={`card ${round ? "is-round" : ""} ${isCurrent ? "is-current" : ""}`} onContextMenu={onMenu}>
      <button
        className="card__hit"
        onClick={onOpen}
        aria-label={`${item.title}${item.subtitle ? `, ${item.subtitle}` : ""}`}
      />
      <div className="card__art">
        <Artwork src={item.thumbnail} kind={kind} iconSize={36} />
        <button
          className="play-btn card__play"
          onClick={(e) => {
            e.stopPropagation();
            onPlay();
          }}
          aria-label={isCurrent && isPlaying ? `Jeda ${item.title}` : `Putar ${item.title}`}
          tabIndex={-1}
        >
          {busy ? (
            <Loader2 size={20} className="spin" />
          ) : isCurrent && isPlaying ? (
            <Pause size={20} fill="currentColor" />
          ) : (
            <Play size={20} fill="currentColor" style={{ marginLeft: 2 }} />
          )}
        </button>
      </div>
      <div>
        <div className="card__title">{item.title}</div>
        {(item.subtitle || !playable) && <div className="card__sub" style={{ marginTop: 2 }}>{item.subtitle}</div>}
      </div>
    </div>
  );
});

/** Renders YT Music shelf items as cards with real open/play behaviour. */
export function ShelfCards({ items }: { items: ShelfItem[] }) {
  const { currentTrack, isPlaying, playTrack, togglePlay } = usePlayer();
  const { navigate } = useRouter();
  const { openMenu } = useAppUI();
  const { play, busyId } = usePlayCollection();
  const tracks = React.useMemo(() => shelfTracks(items), [items]);

  return (
    <>
      {items.map((item, i) => {
        const playable = isPlayable(item);
        const current = playable && currentTrack?.id === item.id;
        const data: CardData = { ...item, subtitle: cleanSubtitle(item) };
        return (
          <MediaCard
            key={`${item.id}-${i}`}
            item={data}
            isCurrent={current}
            isPlaying={isPlaying}
            busy={busyId === item.id}
            onOpen={() => {
              if (playable) {
                if (current) togglePlay();
                else playTrack(shelfItemToTrack(item), tracks);
              } else navigate({ name: "browse", id: item.id });
            }}
            onPlay={() => {
              if (playable) {
                if (current) togglePlay();
                else playTrack(shelfItemToTrack(item), tracks);
              } else play(item.id);
            }}
            onMenu={(e) => {
              e.preventDefault();
              if (playable) openMenu({ kind: "track", track: shelfItemToTrack(item) }, { x: e.clientX, y: e.clientY });
              else if (item.type !== "song" && item.type !== "video")
                openMenu(
                  {
                    kind: "collection",
                    item: { id: item.id, type: item.type, title: item.title, subtitle: item.subtitle, thumbnail: item.thumbnail },
                  },
                  { x: e.clientX, y: e.clientY }
                );
            }}
          />
        );
      })}
    </>
  );
}

export function shelfHasOnlyArtists(shelf: Shelf): boolean {
  return shelf.items.length > 0 && shelf.items.every((i) => i.type === "artist");
}
