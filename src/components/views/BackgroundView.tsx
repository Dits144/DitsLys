"use client";

import React from "react";
import { Play, Search } from "lucide-react";
import { usePlayer } from "@/context/PlayerContext";
import { useResource } from "@/lib/api";
import { useRouter } from "@/lib/router";
import type { Track } from "@/types/music";
import { usePageMeta } from "../layout/PageMeta";
import { TrackList } from "../music/SongRow";
import { EmptyState, ErrorState, RowsSkeleton } from "../ui/States";

// `id` must match Audius' own genre names.
const GENRES = [
  { id: "", label: "Semua" },
  { id: "Lo-Fi", label: "Lo-Fi" },
  { id: "Pop", label: "Pop" },
  { id: "Hip-Hop/Rap", label: "Hip-Hop" },
  { id: "R&B/Soul", label: "R&B & Soul" },
  { id: "Electronic", label: "Elektronik" },
  { id: "House", label: "House" },
  { id: "Rock", label: "Rock" },
  { id: "Acoustic", label: "Akustik" },
  { id: "Ambient", label: "Ambient" },
  { id: "Jazz", label: "Jazz" },
  { id: "Alternative", label: "Alternatif" },
];

/** Songs with real audio files (Audius), which keep playing when the app is left. */
export function BackgroundView() {
  usePageMeta("Putar di latar");
  const { view, navigate } = useRouter();
  const { playTrack } = usePlayer();
  const genre = view.name === "background" ? view.genre || "" : "";
  const params = new URLSearchParams({ mode: "trending" });
  if (genre) params.set("genre", genre);
  const res = useResource<{ tracks: Track[] }>(`/api/audius?${params.toString()}`, 30 * 60_000);
  const tracks = res.data?.tracks || [];

  return (
    <div>
      <div className="page-head">
        <h1 className="page-title">Putar di latar</h1>
        <p className="page-sub">
          Lagu gratis dari Audius, kebanyakan musisi independen. Tetap jalan saat kamu membuka aplikasi lain atau mengunci layar.
        </p>
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "16px 0" }}>
        <button className="btn btn--primary" disabled={!tracks.length} onClick={() => playTrack(tracks[0], tracks)}>
          <Play size={18} fill="currentColor" aria-hidden /> Putar semua
        </button>
        <button className="btn btn--outline" onClick={() => navigate({ name: "search" })}>
          <Search size={18} aria-hidden /> Cari lagu
        </button>
      </div>

      <div className="chip-row" role="group" aria-label="Genre" style={{ marginBottom: 24 }}>
        {GENRES.map((g) => (
          <button
            key={g.id || "all"}
            className="chip"
            aria-pressed={genre === g.id}
            onClick={() => navigate({ name: "background", genre: g.id || undefined }, { replace: true })}
          >
            {g.label}
          </button>
        ))}
      </div>

      {res.loading && !res.data && <RowsSkeleton count={8} />}
      {res.error && !res.data && <ErrorState message={res.error} onRetry={res.reload} />}
      {res.data && !tracks.length && (
        <EmptyState icon={<Search size={40} />} title="Belum ada lagu di genre ini" body="Coba pilih genre lain." />
      )}
      {tracks.length > 0 && <TrackList tracks={tracks} label="Lagu Audius" />}
    </div>
  );
}
