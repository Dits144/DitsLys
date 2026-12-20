"use client";

import React, { useState } from "react";
import {
  Heart,
  ListEnd,
  ListMusic,
  ListPlus,
  Plus,
  Share2,
  User,
  X,
} from "lucide-react";
import { usePlayer } from "@/context/PlayerContext";
import type { Track } from "@/types/music";

interface TrackActionSheetProps {
  track: Track | null;
  onClose: () => void;
  onOpenArtist?: (artistId: string) => void;
}

export function TrackActionSheet({
  track,
  onClose,
  onOpenArtist,
}: TrackActionSheetProps) {
  const {
    playNextInQueue,
    addToQueue,
    isFavorite,
    toggleFavorite,
    playlists,
    createPlaylist,
    addTrackToPlaylist,
  } = usePlayer();

  const [showPlPicker, setShowPlPicker] = useState(false);
  const [newPlName, setNewPlName] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  if (!track) return null;

  const fav = isFavorite(track.id);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast(null);
      onClose();
    }, 650);
  };

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            marginBottom: 16,
            paddingBottom: 12,
            borderBottom: "1px solid var(--border)",
          }}
        >
          <img
            src={track.thumbnail}
            alt={track.title}
            style={{ width: 48, height: 48, borderRadius: 10, objectFit: "cover" }}
          />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="track-title">{track.title}</div>
            <div className="track-artist">{track.artist}</div>
          </div>
          <button onClick={onClose} style={{ padding: 6, color: "var(--muted)" }}>
            <X size={20} />
          </button>
        </div>

        {toast && (
          <div
            style={{
              padding: "8px 12px",
              borderRadius: 10,
              background: "var(--accent-soft)",
              color: "var(--accent)",
              fontWeight: 700,
              fontSize: 13,
              marginBottom: 12,
            }}
          >
            {toast}
          </div>
        )}

        {!showPlPicker ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <SheetRow
              icon={<ListMusic size={19} />}
              label="Putar selanjutnya (Play next)"
              onClick={() => {
                playNextInQueue(track);
                notify("Ditambahkan ke urutan berikutnya");
              }}
            />
            <SheetRow
              icon={<ListEnd size={19} />}
              label="Tambahkan ke antrean (Add to queue)"
              onClick={() => {
                addToQueue(track);
                notify("Ditambahkan ke antrean");
              }}
            />
            <SheetRow
              icon={<Heart size={19} fill={fav ? "currentColor" : "none"} />}
              label={fav ? "Hapus dari Favorit" : "Simpan ke Favorit"}
              accent={fav}
              onClick={() => {
                toggleFavorite(track);
                notify(fav ? "Dihapus dari Favorit" : "Disimpan ke Favorit");
              }}
            />
            <SheetRow
              icon={<ListPlus size={19} />}
              label="Tambahkan ke Playlist"
              onClick={() => setShowPlPicker(true)}
            />
            {track.artistId && onOpenArtist && (
              <SheetRow
                icon={<User size={19} />}
                label="Lihat Artis"
                onClick={() => {
                  onClose();
                  onOpenArtist(track.artistId!);
                }}
              />
            )}
            <SheetRow
              icon={<Share2 size={19} />}
              label="Bagikan Lagu"
              onClick={async () => {
                const url = `${window.location.origin}/?song=${track.id}`;
                if (navigator.share) {
                  await navigator.share({ title: track.title, text: track.artist, url }).catch(() => {});
                  onClose();
                } else {
                  await navigator.clipboard.writeText(url).catch(() => {});
                  notify("Link lagu disalin");
                }
              }}
            />
          </div>
        ) : (
          <div>
            <div style={{ fontWeight: 700, marginBottom: 10 }}>Pilih Playlist</div>
            <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
              <input
                value={newPlName}
                onChange={(e) => setNewPlName(e.target.value)}
                placeholder="Nama playlist baru..."
                style={{
                  flex: 1,
                  background: "var(--card)",
                  border: "1px solid var(--border)",
                  borderRadius: 12,
                  padding: "9px 12px",
                  outline: "none",
                }}
              />
              <button
                className="primary-btn"
                onClick={() => {
                  if (!newPlName.trim()) return;
                  createPlaylist(newPlName, track);
                  setNewPlName("");
                  notify("Playlist dibuat & lagu ditambahkan");
                }}
              >
                <Plus size={16} /> Buat
              </button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {playlists.map((pl) => (
                <button
                  key={pl.id}
                  onClick={() => {
                    addTrackToPlaylist(pl.id, track);
                    notify(`Ditambahkan ke ${pl.name}`);
                  }}
                  className="track-row"
                >
                  <div className="track-meta">
                    <div className="track-title">{pl.name}</div>
                    <div className="track-artist">{pl.tracks.length} lagu</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function SheetRow({
  icon,
  label,
  onClick,
  accent,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  accent?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 14,
        padding: "12px 10px",
        borderRadius: 12,
        textAlign: "left",
        fontWeight: 600,
        fontSize: 14,
        color: accent ? "var(--accent)" : "var(--text)",
      }}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}
