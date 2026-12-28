"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Download, Keyboard, Link2, Smartphone, Upload } from "lucide-react";
import { usePwa } from "../pwa/PwaProvider";
import { usePlayer } from "@/context/PlayerContext";
import { readBackgroundLog } from "@/lib/backgroundLog";
import { useLocalMusic, withLocalCovers } from "@/lib/localMusic";
import { storage } from "@/lib/storage";
import { useRouter } from "@/lib/router";
import type { PlayStats } from "@/types/music";
import { useAppUI } from "../AppUI";
import { usePageMeta } from "../layout/PageMeta";
import { TrackList } from "../music/SongRow";
import { PlaybackSettings, Setting, Switch } from "../player/PlaybackSettings";
import { ImportDialog } from "./ImportDialog";
import { RecapBanner } from "./Recap";

const EMPTY: PlayStats = { totalPlays: 0, minutesListened: 0, trackCounts: {}, artistCounts: {} };

export function ProfileView({ onShortcuts }: { onShortcuts: () => void }) {
  const { history, favorites, theme, toggleTheme, refreshLibrary, showIslandToast } = usePlayer();
  const { navigate } = useRouter();
  const { confirm, isMobile, prefs, setPrefs } = useAppUI();
  const pwa = usePwa();
  const [stats, setStats] = useState<PlayStats>(EMPTY);
  const [importOpen, setImportOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  usePageMeta("Profil");

  useEffect(() => setStats(storage.getStats()), [history, favorites]);

  const own = useLocalMusic().tracks;
  const [bgLog, setBgLog] = useState("");
  useEffect(() => {
    const read = () => setBgLog(readBackgroundLog());
    read();
    document.addEventListener("visibilitychange", read);
    return () => document.removeEventListener("visibilitychange", read);
  }, []);
  const topTracks = useMemo(() => {
    const top = Object.values(stats.trackCounts).sort((a, b) => b.count - a.count).slice(0, 10);
    return withLocalCovers(top.map((t) => t.track), own);
  }, [stats, own]);
  const topArtists = useMemo(
    () => Object.values(stats.artistCounts).sort((a, b) => b.count - a.count).slice(0, 10),
    [stats]
  );
  const minutes = Math.round(stats.minutesListened);

  const backup = () => {
    const blob = new Blob([storage.exportBackup()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ditslys-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showIslandToast("Cadangan diunduh");
  };

  const restore = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const ok = await confirm({
      title: "Pulihkan dari cadangan?",
      body: "Lagu yang disukai, playlist, koleksi, riwayat, dan statistik di perangkat ini akan diganti dengan isi file cadangan.",
      confirmLabel: "Pulihkan",
      danger: true,
    });
    if (!ok) return;
    const text = await file.text();
    if (storage.importBackup(text)) {
      refreshLibrary();
      setStats(storage.getStats());
      showIslandToast("Cadangan dipulihkan");
    } else {
      showIslandToast("File ini bukan cadangan DitsLys yang valid");
    }
  };

  return (
    <div>
      <div className="page-head">
        <h1 className="page-title">Profil</h1>
        <p className="page-sub">Semua data tersimpan di perangkat ini, tanpa akun.</p>
      </div>

      <RecapBanner />

      <section className="section" aria-labelledby="stats-h">
        <div className="section__head">
          <h2 className="section__title" id="stats-h">
            Statistik mendengarkan
          </h2>
        </div>
        <div className="stats">
          <div className="stat">
            <div className="stat__val">{stats.totalPlays.toLocaleString("id-ID")}</div>
            <div className="stat__lbl">kali diputar</div>
          </div>
          <div className="stat">
            <div className="stat__val">{minutes.toLocaleString("id-ID")}</div>
            <div className="stat__lbl">menit didengarkan</div>
          </div>
          <div className="stat">
            <div className="stat__val">{Object.keys(stats.trackCounts).length.toLocaleString("id-ID")}</div>
            <div className="stat__lbl">lagu berbeda</div>
          </div>
          <div className="stat">
            <div className="stat__val">{Object.keys(stats.artistCounts).length.toLocaleString("id-ID")}</div>
            <div className="stat__lbl">artis</div>
          </div>
        </div>
      </section>

      {topArtists.length > 0 && (
        <section className="section" aria-labelledby="artists-h">
          <div className="section__head">
            <h2 className="section__title" id="artists-h">
              Artis teratas
            </h2>
          </div>
          <div className="chip-row" style={{ flexWrap: "wrap" }}>
            {topArtists.map((a) => (
              <button
                key={a.name}
                className="chip"
                onClick={() => (a.id ? navigate({ name: "browse", id: a.id }) : navigate({ name: "search", q: a.name }))}
              >
                {a.name}
                <span style={{ color: "var(--text-2)" }} className="tnum">
                  {a.count}×
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {topTracks.length > 0 && (
        <section className="section" aria-labelledby="tracks-h">
          <div className="section__head">
            <h2 className="section__title" id="tracks-h">
              Paling sering diputar
            </h2>
          </div>
          <TrackList tracks={topTracks} label="Paling sering diputar" />
        </section>
      )}

      <section className="section" aria-labelledby="app-h">
        <div className="section__head">
          <h2 className="section__title" id="app-h">
            Aplikasi
          </h2>
        </div>
        <div className="settings">
          <Setting
            title={pwa.isStandalone || pwa.installed ? "DitsLys sudah terpasang" : "Pasang ke layar utama"}
            desc={
              pwa.isStandalone
                ? "Kamu sedang membuka DitsLys sebagai aplikasi."
                : "Buka layar penuh dari ikon di HP atau komputer, tanpa bilah browser."
            }
            control={
              <button className="btn btn--outline btn--sm" onClick={() => navigate({ name: "download" })}>
                <Smartphone size={16} aria-hidden /> {pwa.isStandalone ? "Perangkat lain" : "Pasang"}
              </button>
            }
          />
          <Setting
            title="Versi aplikasi"
            desc={`${process.env.NEXT_PUBLIC_APP_VERSION || "dev"}${pwa.swActive ? ", siap dipakai offline" : ""}`}
            control={
              pwa.updateReady ? (
                <button className="btn btn--primary btn--sm" onClick={pwa.applyUpdate}>
                  Perbarui
                </button>
              ) : null
            }
          />
        </div>
        {bgLog && (
          <details style={{ marginTop: 16 }}>
            <summary>Catatan putar di latar belakang</summary>
            <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontSize: "var(--fs-14)", userSelect: "text", WebkitUserSelect: "text" }}>{bgLog}</pre>
          </details>
        )}
      </section>

      <section className="section" aria-labelledby="look-h">
        <div className="section__head">
          <h2 className="section__title" id="look-h">
            Tampilan
          </h2>
        </div>
        <div className="settings">
          <Setting
            title="Tema gelap"
            desc="Matikan untuk memakai tema terang"
            control={<Switch checked={theme === "dark"} onChange={toggleTheme} label="Tema gelap" />}
          />
          <Setting
            title="Dynamic Island"
            desc="Pulau pemutar di atas layar HP: ketuk untuk kontrol, juga menampilkan konfirmasi singkat"
            control={<Switch checked={prefs.island} onChange={() => setPrefs({ island: !prefs.island })} label="Dynamic Island" />}
          />
          {!isMobile && (
            <Setting
              title="Pintasan keyboard"
              desc="Kontrol pemutaran tanpa mouse"
              control={
                <button className="btn btn--outline btn--sm" onClick={onShortcuts}>
                  <Keyboard size={16} aria-hidden /> Lihat
                </button>
              }
            />
          )}
        </div>
      </section>

      <section className="section" aria-labelledby="play-h">
        <div className="section__head">
          <h2 className="section__title" id="play-h">
            Pemutaran
          </h2>
        </div>
        <PlaybackSettings />
      </section>

      <section className="section" aria-labelledby="data-h">
        <div className="section__head">
          <h2 className="section__title" id="data-h">
            Data
          </h2>
        </div>
        <div className="settings">
          <Setting
            title="Impor dari YouTube Music"
            desc="Salin playlist atau album lewat link"
            control={
              <button className="btn btn--outline btn--sm" onClick={() => setImportOpen(true)}>
                <Link2 size={16} aria-hidden /> Impor
              </button>
            }
          />
          <Setting
            title="Cadangkan data"
            desc="Unduh lagu yang disukai, playlist, dan riwayat sebagai file JSON"
            control={
              <button className="btn btn--outline btn--sm" onClick={backup}>
                <Download size={16} aria-hidden /> Unduh
              </button>
            }
          />
          <Setting
            title="Pulihkan data"
            desc="Muat file cadangan DitsLys"
            control={
              <>
                <button className="btn btn--outline btn--sm" onClick={() => fileRef.current?.click()}>
                  <Upload size={16} aria-hidden /> Pilih file
                </button>
                <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={restore} />
              </>
            }
          />
        </div>
      </section>

      {importOpen && <ImportDialog onClose={() => setImportOpen(false)} />}
    </div>
  );
}

export const SHORTCUTS: [string, string][] = [
  ["Spasi", "Putar / jeda"],
  ["Shift + →", "Lagu berikutnya"],
  ["Shift + ←", "Lagu sebelumnya"],
  ["→ / ←", "Maju / mundur 5 detik"],
  ["Shift + ↑ / ↓", "Volume naik / turun"],
  ["M", "Bisukan"],
  ["L", "Suka / batal suka lagu ini"],
  ["S", "Acak"],
  ["R", "Mode ulangi"],
  ["F", "Pemutar layar penuh"],
  ["Ctrl/⌘ + K atau /", "Cari"],
  ["?", "Tampilkan pintasan ini"],
];
