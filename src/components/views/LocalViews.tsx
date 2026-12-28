"use client";

import React, { useState } from "react";
import { ArrowDownUp, Check, ChevronDown, ChevronUp, Clock3, MoreHorizontal, Trash2 } from "lucide-react";
import { usePlayer } from "@/context/PlayerContext";
import { totalDurationLabel } from "@/lib/music";
import { useRouter } from "@/lib/router";
import type { Track } from "@/types/music";
import { useAppUI } from "../AppUI";
import { usePageMeta } from "../layout/PageMeta";
import { SongRow, TrackList, TrackListHeader } from "../music/SongRow";
import { EmptyState } from "../ui/States";
import { PlaylistSuggestions } from "./MixView";
import { Hero, LikedCover, NoTracks, PlayActions, PlaylistCover, useTrackFilter } from "./Collection";

function subLine(tracks: Track[]): string {
  const d = totalDurationLabel(tracks);
  return [`${tracks.length} lagu`, d].filter(Boolean).join(" • ");
}

export function LikedView() {
  const { favorites } = usePlayer();
  const { navigate } = useRouter();
  usePageMeta("Lagu yang Disukai");
  const { q, filtered, input } = useTrackFilter(favorites);

  return (
    <div>
      <Hero art={<LikedCover className="hero__art" />} kind="Playlist" title="Lagu yang Disukai" sub={subLine(favorites)} />
      <PlayActions tracks={favorites} label="Lagu yang Disukai">
        {favorites.length > 0 && <div className="actionbar__end">{input}</div>}
      </PlayActions>
      {favorites.length === 0 ? (
        <EmptyState
          title="Lagu yang kamu sukai akan muncul di sini"
          body="Ketuk ikon hati pada lagu mana pun untuk menyimpannya."
          action={
            <button className="btn btn--primary" onClick={() => navigate({ name: "search" })}>
              Cari lagu
            </button>
          }
        />
      ) : filtered.length === 0 ? (
        <NoTracks text={`Tidak ada lagu yang cocok dengan “${q}”.`} />
      ) : (
        <TrackList tracks={filtered} showHeader query={q} label="Lagu yang Disukai" />
      )}
    </div>
  );
}

export function RecentView() {
  const { history } = usePlayer();
  usePageMeta("Baru saja diputar");
  const { q, filtered, input } = useTrackFilter(history);
  return (
    <div>
      <Hero
        art={
          <div className="hero__art" aria-hidden>
            <Clock3 size={72} />
          </div>
        }
        kind="Riwayat"
        title="Baru saja diputar"
        sub={`${history.length} lagu terakhir di perangkat ini`}
      />
      <PlayActions tracks={history} label="Baru saja diputar">
        {history.length > 0 && <div className="actionbar__end">{input}</div>}
      </PlayActions>
      {history.length === 0 ? (
        <EmptyState title="Belum ada riwayat" body="Lagu yang kamu putar akan tercatat di sini." />
      ) : filtered.length === 0 ? (
        <NoTracks text={`Tidak ada lagu yang cocok dengan “${q}”.`} />
      ) : (
        <TrackList tracks={filtered} showHeader query={q} label="Baru saja diputar" />
      )}
    </div>
  );
}

export function PlaylistView({ id }: { id: string }) {
  const { playlists, renamePlaylist, movePlaylistTrack, deletePlaylist, removeTrackFromPlaylist, showIslandToast } = usePlayer();
  const { prompt, confirm, openMenu } = useAppUI();
  const { navigate } = useRouter();
  const pl = playlists.find((p) => p.id === id);
  usePageMeta(pl?.name || "Playlist", pl?.tracks[0]?.thumbnail);
  const [reorder, setReorder] = useState(false);
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);
  const { q, filtered, input } = useTrackFilter(pl?.tracks || []);

  if (!pl) {
    return (
      <EmptyState
        title="Playlist tidak ditemukan"
        body="Playlist ini mungkin sudah dihapus atau berasal dari perangkat lain."
        action={
          <button className="btn btn--outline" onClick={() => navigate({ name: "library" })}>
            Buka Koleksi
          </button>
        }
      />
    );
  }

  const rename = async () => {
    const name = await prompt({ title: "Ubah nama playlist", label: "Nama playlist", initial: pl.name, confirmLabel: "Simpan" });
    if (name) renamePlaylist(pl.id, name);
  };

  const remove = async () => {
    const ok = await confirm({
      title: `Hapus “${pl.name}”?`,
      body: `Playlist ini berisi ${pl.tracks.length} lagu dan akan dihapus dari perangkat ini. Tindakan ini tidak bisa dibatalkan.`,
      confirmLabel: "Hapus",
      danger: true,
    });
    if (ok) {
      deletePlaylist(pl.id);
      showIslandToast("Playlist dihapus");
      navigate({ name: "library" }, { replace: true });
    }
  };

  return (
    <div>
      <Hero
        art={<PlaylistCover tracks={pl.tracks} className="hero__art" />}
        kind="Playlist"
        title={pl.name}
        sub={subLine(pl.tracks)}
        onTitleClick={rename}
      />
      <PlayActions tracks={pl.tracks} label={pl.name}>
        {pl.tracks.length > 1 && (
          <button
            className={`btn btn--sm ${reorder ? "btn--primary" : "btn--outline"}`}
            onClick={() => setReorder((r) => !r)}
            aria-pressed={reorder}
          >
            {reorder ? <Check size={16} aria-hidden /> : <ArrowDownUp size={16} aria-hidden />}
            {reorder ? "Selesai" : "Atur urutan"}
          </button>
        )}
        <button
          className="icon-btn"
          style={{ width: 48, height: 48 }}
          onClick={(e) => openMenu({ kind: "localPlaylist", playlistId: pl.id }, e.currentTarget)}
          aria-label={`Pilihan lain untuk ${pl.name}`}
          aria-haspopup="menu"
        >
          <MoreHorizontal size={24} />
        </button>
        {!reorder && pl.tracks.length > 0 && <div className="actionbar__end">{input}</div>}
      </PlayActions>

      {pl.tracks.length === 0 ? (
        <EmptyState
          title="Playlist ini masih kosong"
          body="Buka menu (⋯) pada lagu mana pun lalu pilih “Tambahkan ke playlist”."
          action={
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
              <button className="btn btn--primary" onClick={() => navigate({ name: "search" })}>
                Cari lagu
              </button>
              <button className="btn btn--ghost" onClick={remove}>
                <Trash2 size={16} aria-hidden /> Hapus playlist
              </button>
            </div>
          }
        />
      ) : reorder ? (
        <div className="tracklist" role="list" aria-label={`Atur urutan ${pl.name}`}>
          <p className="sr-only">Seret baris, atau gunakan tombol naik dan turun untuk mengubah urutan.</p>
          <TrackListHeader />
          {pl.tracks.map((t, i) => (
            <SongRow
              key={`${t.id}-${i}`}
              track={t}
              index={i}
              list={pl.tracks}
              playlistId={pl.id}
              drag={{
                isDragging: dragFrom === i,
                isDropTarget: dragOver === i && dragFrom !== i,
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
                  if (dragFrom !== null && dragFrom !== i) movePlaylistTrack(pl.id, dragFrom, i);
                  setDragFrom(null);
                  setDragOver(null);
                },
                onDragEnd: () => {
                  setDragFrom(null);
                  setDragOver(null);
                },
              }}
              endSlot={
                <>
                  <button className="icon-btn icon-btn--sm" onClick={() => movePlaylistTrack(pl.id, i, i - 1)} disabled={i === 0} aria-label={`Naikkan ${t.title}`}>
                    <ChevronUp size={18} />
                  </button>
                  <button
                    className="icon-btn icon-btn--sm"
                    onClick={() => movePlaylistTrack(pl.id, i, i + 1)}
                    disabled={i === pl.tracks.length - 1}
                    aria-label={`Turunkan ${t.title}`}
                  >
                    <ChevronDown size={18} />
                  </button>
                  <button className="icon-btn icon-btn--sm" onClick={() => removeTrackFromPlaylist(pl.id, t.id)} aria-label={`Hapus ${t.title} dari playlist`}>
                    <Trash2 size={16} />
                  </button>
                </>
              }
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <NoTracks text={`Tidak ada lagu yang cocok dengan “${q}”.`} />
      ) : (
        <TrackList tracks={filtered} showHeader query={q} playlistId={pl.id} label={pl.name} />
      )}
      {!reorder && !q && pl.tracks.length > 0 && <PlaylistSuggestions playlist={pl} />}
    </div>
  );
}
