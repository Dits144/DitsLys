"use client";

import React, { useMemo, useState } from "react";
import { Clock3, FileMusic, Heart, LayoutGrid, Link2, List, Loader2, Play, Plus, Search } from "lucide-react";
import { usePlayer } from "@/context/PlayerContext";
import { useLocalMusic } from "@/lib/localMusic";
import { useRouter, type LibraryTab, type View } from "@/lib/router";
import { useAppUI } from "../AppUI";
import { usePageMeta } from "../layout/PageMeta";
import { usePlayCollection, type CardData } from "../music/MediaCard";
import { Artwork } from "../ui/Artwork";
import { EmptyState } from "../ui/States";
import { PlaylistCover } from "./Collection";
import { ImportDialog } from "./ImportDialog";

type Entry = {
  key: string;
  view: View;
  title: string;
  sub: string;
  kind: "liked" | "recent" | "mymusic" | "local" | "artist" | "album" | "playlist";
  art?: string;
  localId?: string;
  sortTime: number;
  pinned?: boolean;
  card: CardData;
};

const TABS: { id: LibraryTab; label: string }[] = [
  { id: "all", label: "Semua" },
  { id: "playlists", label: "Playlist" },
  { id: "artists", label: "Artis" },
  { id: "albums", label: "Album" },
];

export function LibraryView() {
  const { view, navigate } = useRouter();
  const { favorites, history, playlists, saved, createPlaylist, playTrack } = usePlayer();
  const { prefs, setPrefs, prompt, openMenu } = useAppUI();
  const { play: playCollection, busyId } = usePlayCollection();
  const [q, setQ] = useState("");
  const mine = useLocalMusic().tracks;
  const [importOpen, setImportOpen] = useState(false);
  const tab: LibraryTab = view.name === "library" ? view.tab || "all" : "all";
  usePageMeta("Koleksi Kamu");

  const entries = useMemo(() => {
    const list: Entry[] = [];
    if (tab === "all" || tab === "playlists") {
      list.push({
        key: "liked",
        view: { name: "liked" },
        title: "Lagu yang Disukai",
        sub: `Playlist • ${favorites.length} lagu`,
        kind: "liked",
        sortTime: Infinity,
        pinned: true,
        card: { id: "liked", type: "playlist", title: "Lagu yang Disukai", subtitle: `${favorites.length} lagu`, thumbnail: "" },
      });
      list.push({
        key: "mymusic",
        view: { name: "mymusic" },
        title: "Musik Saya",
        sub: mine.length ? `${mine.length} file di perangkat ini` : "Tambahkan file musikmu",
        kind: "mymusic",
        sortTime: Infinity,
        pinned: true,
        card: { id: "mymusic", type: "playlist", title: "Musik Saya", subtitle: `${mine.length} lagu`, thumbnail: "" },
      });
      if (history.length) {
        list.push({
          key: "recent",
          view: { name: "recent" },
          title: "Baru saja diputar",
          sub: `${history.length} lagu`,
          kind: "recent",
          sortTime: Infinity,
          pinned: true,
          card: { id: "recent", type: "playlist", title: "Baru saja diputar", subtitle: `${history.length} lagu`, thumbnail: "" },
        });
      }
      for (const p of playlists) {
        list.push({
          key: p.id,
          view: { name: "playlist", id: p.id },
          title: p.name,
          sub: `Playlist • ${p.tracks.length} lagu`,
          kind: "local",
          art: p.tracks[0]?.thumbnail,
          localId: p.id,
          sortTime: p.createdAt,
          card: { id: p.id, type: "playlist", title: p.name, subtitle: `${p.tracks.length} lagu`, thumbnail: p.tracks[0]?.thumbnail || "" },
        });
      }
    }
    for (const s of saved) {
      const t: LibraryTab = s.type === "artist" ? "artists" : s.type === "album" ? "albums" : "playlists";
      if (tab !== "all" && tab !== t) continue;
      const kindLabel = s.type === "artist" ? "Artis" : s.type === "album" ? "Album" : "Playlist";
      list.push({
        key: s.id,
        view: { name: "browse", id: s.id },
        title: s.title,
        sub: s.type === "artist" ? "Artis" : `${kindLabel}${s.subtitle ? ` • ${s.subtitle}` : ""}`,
        kind: s.type,
        art: s.thumbnail,
        sortTime: s.savedAt,
        card: { id: s.id, type: s.type, title: s.title, subtitle: s.type === "artist" ? "Artis" : s.subtitle, thumbnail: s.thumbnail },
      });
    }
    const needle = q.trim().toLowerCase();
    const filtered = needle ? list.filter((e) => `${e.title} ${e.sub}`.toLowerCase().includes(needle)) : list;
    const pinned = filtered.filter((e) => e.pinned);
    const rest = filtered.filter((e) => !e.pinned);
    rest.sort((a, b) => (prefs.librarySort === "alpha" ? a.title.localeCompare(b.title, "id") : b.sortTime - a.sortTime));
    return [...pinned, ...rest];
  }, [tab, favorites.length, history.length, mine.length, playlists, saved, q, prefs.librarySort]);

  const create = async () => {
    const name = await prompt({
      title: "Buat playlist",
      label: "Nama playlist",
      placeholder: `Playlist saya #${playlists.length + 1}`,
      confirmLabel: "Buat",
    });
    if (name) {
      const pl = createPlaylist(name);
      navigate({ name: "playlist", id: pl.id });
    }
  };

  const playEntry = (e: Entry) => {
    if (e.kind === "liked" && favorites[0]) playTrack(favorites[0], favorites);
    else if (e.kind === "recent" && history[0]) playTrack(history[0], history);
    else if (e.kind === "mymusic") {
      if (mine[0]) playTrack(mine[0], mine);
      else navigate({ name: "mymusic" });
    } else if (e.kind === "local") {
      const pl = playlists.find((p) => p.id === e.localId);
      if (pl?.tracks[0]) playTrack(pl.tracks[0], pl.tracks);
    } else playCollection(e.key);
  };

  const onMenu = (e: Entry, ev: React.MouseEvent) => {
    if (e.localId) {
      ev.preventDefault();
      openMenu({ kind: "localPlaylist", playlistId: e.localId }, { x: ev.clientX, y: ev.clientY });
    } else if (e.kind === "artist" || e.kind === "album" || e.kind === "playlist") {
      ev.preventDefault();
      openMenu({ kind: "collection", item: { id: e.key, type: e.kind, title: e.title, subtitle: e.card.subtitle, thumbnail: e.art || "" } }, { x: ev.clientX, y: ev.clientY });
    }
  };

  const art = (e: Entry, cls: string, size?: number) => {
    if (e.kind === "liked")
      return (
        <span className={`${cls} is-liked`} style={{ display: "grid", placeItems: "center", background: "var(--accent)", color: "var(--on-accent)" }}>
          <Heart size={size ? size / 2.4 : 48} fill="currentColor" aria-hidden />
        </span>
      );
    if (e.kind === "mymusic")
      return (
        <span className={cls} style={{ display: "grid", placeItems: "center", color: "var(--accent)" }}>
          <FileMusic size={size ? size / 2.4 : 48} aria-hidden />
        </span>
      );
    if (e.kind === "recent")
      return (
        <span className={cls} style={{ display: "grid", placeItems: "center", color: "var(--text-2)" }}>
          <Clock3 size={size ? size / 2.4 : 48} aria-hidden />
        </span>
      );
    if (e.kind === "local") {
      const pl = playlists.find((p) => p.id === e.localId);
      return <PlaylistCover tracks={pl?.tracks || []} className={cls} size={size} />;
    }
    return <Artwork src={e.art} kind={e.kind === "artist" ? "artist" : e.kind === "album" ? "album" : "playlist"} className={`${cls} ${e.kind === "artist" ? "is-round" : ""}`} size={size} iconSize={size ? size / 2.4 : 40} />;
  };

  return (
    <div>
      <div className="page-head" style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <h1 className="page-title" style={{ flex: 1, minWidth: 0, whiteSpace: "nowrap" }}>
          Koleksi Kamu
        </h1>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="btn btn--outline btn--sm" onClick={() => setImportOpen(true)} aria-label="Impor dari YouTube Music">
            <Link2 size={16} aria-hidden /> <span className="btn-label">Impor</span>
          </button>
          <button className="btn btn--primary btn--sm" onClick={create}>
            <Plus size={16} aria-hidden /> Playlist baru
          </button>
        </div>
      </div>

      <div className="chip-row" role="group" aria-label="Jenis koleksi" style={{ marginBottom: 16 }}>
        {TABS.map((t) => (
          <button
            key={t.id}
            className="chip"
            aria-pressed={tab === t.id}
            onClick={() => navigate({ name: "library", tab: t.id }, { replace: true })}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="lib-toolbar">
        <label className="search-field lib-toolbar__search" style={{ height: 36 }}>
          <Search size={16} aria-hidden />
          <span className="sr-only">Cari di Koleksi Kamu</span>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari di Koleksi Kamu" />
        </label>
        <div className="lib-toolbar__end">
          <label className="sr-only" htmlFor="lib-sort">
            Urutkan
          </label>
          <select
            id="lib-sort"
            className="select"
            value={prefs.librarySort}
            onChange={(e) => setPrefs({ librarySort: e.target.value as "recent" | "alpha" })}
          >
            <option value="recent">Terbaru</option>
            <option value="alpha">Abjad</option>
          </select>
          <button
            className={`icon-btn icon-btn--sm ${prefs.libraryView === "list" ? "is-on" : ""}`}
            onClick={() => setPrefs({ libraryView: "list" })}
            aria-pressed={prefs.libraryView === "list"}
            aria-label="Tampilan daftar"
          >
            <List size={18} />
          </button>
          <button
            className={`icon-btn icon-btn--sm ${prefs.libraryView === "grid" ? "is-on" : ""}`}
            onClick={() => setPrefs({ libraryView: "grid" })}
            aria-pressed={prefs.libraryView === "grid"}
            aria-label="Tampilan kisi"
          >
            <LayoutGrid size={18} />
          </button>
        </div>
      </div>

      {entries.length === 0 ? (
        <EmptyState
          title={q ? `Tidak ada yang cocok dengan “${q}”` : tab === "artists" ? "Belum ada artis yang diikuti" : tab === "albums" ? "Belum ada album yang disimpan" : "Koleksi masih kosong"}
          body={
            q
              ? "Coba kata kunci lain."
              : tab === "artists"
                ? "Buka halaman artis lalu ketuk “Ikuti”."
                : tab === "albums"
                  ? "Buka album lalu ketuk ikon simpan."
                  : "Buat playlist atau simpan album dan artis favoritmu."
          }
        />
      ) : prefs.libraryView === "grid" ? (
        <div className="card-grid">
          {entries.map((e) => (
            <div key={e.key} className={`card ${e.kind === "artist" ? "is-round" : ""}`} onContextMenu={(ev) => onMenu(e, ev)}>
              <button className="card__hit" onClick={() => navigate(e.view)} aria-label={`${e.title}, ${e.sub}`} />
              <div className="card__art">
                {art(e, "card__fill", undefined)}
                <button className="play-btn card__play" tabIndex={-1} onClick={() => playEntry(e)} aria-label={`Putar ${e.title}`}>
                  {busyId === e.key ? <Loader2 size={20} className="spin" /> : <Play size={20} fill="currentColor" style={{ marginLeft: 2 }} />}
                </button>
              </div>
              <div>
                <div className="card__title">{e.title}</div>
                <div className="card__sub" style={{ marginTop: 2 }}>
                  {e.sub}
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {entries.map((e) => (
            <li key={e.key}>
              <button className="lib-item" onClick={() => navigate(e.view)} onContextMenu={(ev) => onMenu(e, ev)} style={{ padding: "8px" }}>
                {art(e, "lib-item__art", 48)}
                <span className="lib-item__meta">
                  <span className="lib-item__title" style={{ display: "block" }}>
                    {e.title}
                  </span>
                  <span className="lib-item__sub" style={{ display: "block" }}>
                    {e.sub}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {importOpen && <ImportDialog onClose={() => setImportOpen(false)} />}
    </div>
  );
}

