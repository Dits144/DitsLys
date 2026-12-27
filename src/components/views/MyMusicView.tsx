"use client";

import React, { useRef, useState } from "react";
import { FileMusic, Loader2, Play, Plus, Shuffle } from "lucide-react";
import { usePlayer } from "@/context/PlayerContext";
import { addLocalFiles, useLocalMusic } from "@/lib/localMusic";
import { shuffled } from "@/lib/music";
import { usePageMeta } from "../layout/PageMeta";
import { TrackList } from "../music/SongRow";
import { EmptyState, RowsSkeleton } from "../ui/States";
import { NoTracks, useTrackFilter } from "./Collection";

function sizeLabel(bytes: number): string {
  const mb = bytes / 1024 / 1024;
  return mb >= 1024 ? `${(mb / 1024).toFixed(1).replace(".", ",")} GB` : `${Math.max(1, Math.round(mb))} MB`;
}

/** The listener's own audio files. They play natively, so they continue with the screen locked. */
export function MyMusicView() {
  usePageMeta("Musik Saya");
  const { loaded, error, tracks, bytes } = useLocalMusic();
  const { playTrack, showIslandToast } = usePlayer();
  const input = useRef<HTMLInputElement | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const { q, filtered, input: filterInput } = useTrackFilter(tracks);

  const onFiles = async (list: File[]) => {
    if (!list.length || progress) return;
    setNotice(null);
    setProgress({ done: 0, total: list.length });
    try {
      const r = await addLocalFiles(list, (done, total) => setProgress({ done, total }));
      const notes: string[] = [];
      if (r.duplicates) notes.push(`${r.duplicates} file dilewati karena sudah ada.`);
      if (r.unsupported.length) notes.push(`Tidak bisa diputar di perangkat ini: ${r.unsupported.join(", ")}.`);
      if (r.full) notes.push("Penyimpanan penuh. Hapus beberapa lagu, lalu tambahkan sisanya.");
      setNotice(notes.join(" ") || null);
      if (r.added) showIslandToast(`${r.added} lagu ditambahkan`);
    } finally {
      setProgress(null);
    }
  };

  const addButton = (
    <button className="btn btn--primary" onClick={() => input.current?.click()} disabled={Boolean(progress) || Boolean(error)}>
      {progress ? <Loader2 size={18} className="spin" aria-hidden /> : <Plus size={18} aria-hidden />}
      {progress ? `Menambahkan ${progress.done + 1} dari ${progress.total}` : "Tambah lagu"}
    </button>
  );

  return (
    <div>
      <div className="page-head">
        <h1 className="page-title">Musik Saya</h1>
        <p className="page-sub">
          {tracks.length
            ? `${tracks.length} lagu, ${sizeLabel(bytes)} di perangkat ini. Tetap jalan saat layar dikunci.`
            : "File MP3 atau M4A milikmu. Tetap jalan saat layar dikunci, juga tanpa internet."}
        </p>
      </div>

      <input
        ref={input}
        type="file"
        multiple
        accept="audio/*,.mp3,.m4a,.aac,.wav,.flac"
        hidden
        onChange={(e) => {
          const list = Array.from(e.target.files || []);
          e.target.value = "";
          onFiles(list);
        }}
      />

      {tracks.length > 0 && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", margin: "16px 0" }}>
          <button className="btn btn--primary" onClick={() => playTrack(tracks[0], tracks)}>
            <Play size={18} fill="currentColor" aria-hidden /> Putar semua
          </button>
          <button
            className="btn btn--outline"
            onClick={() => {
              const list = shuffled(tracks);
              playTrack(list[0], list);
            }}
          >
            <Shuffle size={18} aria-hidden /> Acak
          </button>
          <button className="btn btn--outline" onClick={() => input.current?.click()} disabled={Boolean(progress)}>
            {progress ? <Loader2 size={18} className="spin" aria-hidden /> : <Plus size={18} aria-hidden />}
            {progress ? `${progress.done + 1} dari ${progress.total}` : "Tambah lagu"}
          </button>
          {tracks.length > 5 && <div className="actionbar__end">{filterInput}</div>}
        </div>
      )}

      <div aria-live="polite">
        {(error || notice) && (
          <p className="page-sub" style={{ margin: "8px 0 16px", color: "var(--accent)", overflowWrap: "anywhere" }}>
            {error || notice}
          </p>
        )}
      </div>

      {!loaded ? (
        <RowsSkeleton count={5} />
      ) : tracks.length === 0 ? (
        <EmptyState
          icon={<FileMusic size={40} />}
          title="Belum ada lagu"
          body="Pilih file dari aplikasi File atau penyimpanan HP. Lagu hanya disimpan di perangkat ini dan tidak diunggah."
          action={addButton}
        />
      ) : filtered.length === 0 ? (
        <NoTracks text={`Tidak ada lagu yang cocok dengan “${q}”.`} />
      ) : (
        <TrackList tracks={filtered} query={q} label="Musik Saya" />
      )}
    </div>
  );
}
