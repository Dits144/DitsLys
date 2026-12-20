"use client";

import React, { useState } from "react";
import { usePlayer } from "@/context/PlayerContext";
import { useRouter } from "@/lib/router";
import type { BrowseDetail, Track } from "@/types/music";
import { Dialog } from "../ui/Dialog";

/** Import a YouTube / YouTube Music playlist, album or song by URL (uses /api/resolve). */
export function ImportDialog({ onClose }: { onClose: () => void }) {
  const { createPlaylist, addTrackToPlaylist, playTrack } = usePlayer();
  const { navigate } = useRouter();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);

  const run = async () => {
    const clean = url.trim();
    if (!clean) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/resolve?url=${encodeURIComponent(clean)}`);
      const d = (await res.json()) as { kind?: string; detail?: BrowseDetail; track?: Track; error?: string };
      if (!res.ok) {
        setMsg({ text: d.error === "Unsupported YouTube/YT Music URL" ? "Link ini bukan link lagu, album, atau playlist YouTube." : "Link tidak bisa dibuka. Periksa lagi link-nya.", error: true });
      } else if (d.kind === "collection" && d.detail) {
        const pl = createPlaylist(d.detail.title);
        for (const t of d.detail.tracks) addTrackToPlaylist(pl.id, t);
        onClose();
        navigate({ name: "playlist", id: pl.id });
      } else if (d.kind === "track" && d.track) {
        playTrack(d.track);
        onClose();
      } else {
        setMsg({ text: "Tidak ada lagu yang ditemukan di link ini.", error: true });
      }
    } catch {
      setMsg({ text: "Gagal terhubung. Periksa koneksi internet, lalu coba lagi.", error: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      title="Impor dari YouTube Music"
      description="Tempel link playlist, album, atau lagu dari YouTube atau YouTube Music. Playlist dan album disimpan sebagai playlist baru di perangkat ini."
      onClose={onClose}
      actions={
        <>
          <button className="btn btn--ghost" onClick={onClose} type="button">
            Batal
          </button>
          <button className="btn btn--primary" type="submit" form="import-form" disabled={busy || !url.trim()}>
            {busy ? "Mengimpor…" : "Impor"}
          </button>
        </>
      }
    >
      <form
        id="import-form"
        onSubmit={(e) => {
          e.preventDefault();
          run();
        }}
      >
        <label className="field-label" htmlFor="import-url">
          Link YouTube atau YouTube Music
        </label>
        <input
          id="import-url"
          className="input"
          type="url"
          inputMode="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://music.youtube.com/playlist?list=…"
          data-autofocus
          autoComplete="off"
        />
        {msg && (
          <p className={`dialog__msg ${msg.error ? "is-error" : ""}`} role={msg.error ? "alert" : "status"}>
            {msg.text}
          </p>
        )}
      </form>
    </Dialog>
  );
}
