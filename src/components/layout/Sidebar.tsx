"use client";

import React, { useMemo, useState } from "react";
import { Clock3, Download, Headphones, Heart, Home, Library, PanelLeftClose, PanelLeftOpen, Plus, Search, TrendingUp } from "lucide-react";
import { usePlayer } from "@/context/PlayerContext";
import { useRouter, type View } from "@/lib/router";
import { useAppUI } from "../AppUI";
import { Artwork } from "../ui/Artwork";

type Filter = "playlists" | "artists" | "albums" | null;

function isActive(view: View, target: View): boolean {
  if (view.name !== target.name) return false;
  if ((view.name === "browse" || view.name === "playlist") && "id" in target) return view.id === target.id;
  return true;
}

export function Sidebar() {
  const { view, navigate } = useRouter();
  const { prefs, setPrefs, prompt, openMenu } = useAppUI();
  const { favorites, history, playlists, saved, createPlaylist } = usePlayer();
  const [filter, setFilter] = useState<Filter>(null);
  const collapsed = prefs.sidebarCollapsed;

  const items = useMemo(() => {
    type Item = {
      key: string;
      view: View;
      title: string;
      sub: string;
      art: string | null;
      kind: "liked" | "playlist" | "album" | "artist" | "song";
      round?: boolean;
      local?: string;
      saved?: (typeof saved)[number];
      icon?: React.ReactNode;
    };
    const list: Item[] = [];
    if (!filter || filter === "playlists") {
      list.push({
        key: "liked",
        view: { name: "liked" },
        title: "Lagu yang Disukai",
        sub: `Playlist • ${favorites.length} lagu`,
        art: null,
        kind: "liked",
      });
      for (const p of playlists) {
        list.push({
          key: p.id,
          view: { name: "playlist", id: p.id },
          title: p.name,
          sub: `Playlist • ${p.tracks.length} lagu`,
          art: p.tracks[0]?.thumbnail || null,
          kind: "playlist",
          local: p.id,
        });
      }
    }
    for (const s of saved) {
      const f: Filter = s.type === "artist" ? "artists" : s.type === "album" ? "albums" : "playlists";
      if (filter && filter !== f) continue;
      list.push({
        key: s.id,
        view: { name: "browse", id: s.id },
        title: s.title,
        sub: s.type === "artist" ? "Artis" : `${s.type === "album" ? "Album" : "Playlist"}${s.subtitle ? ` • ${s.subtitle}` : ""}`,
        art: s.thumbnail,
        kind: s.type === "artist" ? "artist" : s.type === "album" ? "album" : "playlist",
        round: s.type === "artist",
        saved: s,
      });
    }
    return list;
  }, [favorites.length, playlists, saved, filter]);

  const nav: { view: View; label: string; Icon: typeof Home }[] = [
    { view: { name: "home" }, label: "Beranda", Icon: Home },
    { view: { name: "search" }, label: "Cari", Icon: Search },
    { view: { name: "charts" }, label: "Tangga lagu", Icon: TrendingUp },
    { view: { name: "background" }, label: "Putar di latar", Icon: Headphones },
    { view: { name: "download" }, label: "Unduh aplikasi", Icon: Download },
  ];

  const onCreate = async () => {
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

  return (
    <nav className="sidebar" aria-label="Navigasi utama">
      <div className="panel sidebar__nav">
        <div className="sidebar__brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon-192.png" alt="" width={32} height={32} />
          <span className="hide-collapsed">DitsLys</span>
        </div>
        <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {nav.map(({ view: v, label, Icon }) => {
            const active = view.name === v.name;
            return (
              <li key={v.name}>
                <button
                  className="nav-link"
                  aria-current={active ? "page" : undefined}
                  onClick={() => navigate(v)}
                  title={collapsed ? label : undefined}
                  aria-label={collapsed ? label : undefined}
                >
                  <Icon size={22} strokeWidth={active ? 2.4 : 2} aria-hidden />
                  <span className="hide-collapsed">{label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="panel sidebar__lib">
        <div className="sidebar__lib-head">
          <button
            className="nav-link"
            style={{ width: "auto", flex: collapsed ? undefined : 1 }}
            aria-current={view.name === "library" ? "page" : undefined}
            onClick={() => navigate({ name: "library" })}
            title={collapsed ? "Koleksi Kamu" : undefined}
            aria-label={collapsed ? "Koleksi Kamu" : undefined}
          >
            <Library size={22} aria-hidden />
            <span className="hide-collapsed">Koleksi Kamu</span>
          </button>
          <button className="icon-btn icon-btn--sm hide-collapsed" onClick={onCreate} aria-label="Buat playlist" title="Buat playlist">
            <Plus size={18} />
          </button>
          <button
            className="icon-btn icon-btn--sm hide-collapsed hide-md"
            onClick={() => setPrefs({ sidebarCollapsed: true })}
            aria-label="Ciutkan sidebar"
            title="Ciutkan sidebar"
          >
            <PanelLeftClose size={18} />
          </button>
        </div>
        {collapsed && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, paddingBottom: 8 }} className="hide-md">
            <button className="icon-btn" onClick={() => setPrefs({ sidebarCollapsed: false })} aria-label="Bentangkan sidebar" title="Bentangkan sidebar">
              <PanelLeftOpen size={18} />
            </button>
            <button className="icon-btn" onClick={onCreate} aria-label="Buat playlist" title="Buat playlist">
              <Plus size={18} />
            </button>
          </div>
        )}

        <div className="sidebar__filters hide-collapsed" role="group" aria-label="Saring koleksi">
          {(
            [
              ["playlists", "Playlist"],
              ["artists", "Artis"],
              ["albums", "Album"],
            ] as [Exclude<Filter, null>, string][]
          ).map(([id, label]) => (
            <button key={id} className="chip" aria-pressed={filter === id} onClick={() => setFilter(filter === id ? null : id)}>
              {label}
            </button>
          ))}
        </div>

        <ul className="sidebar__list" style={{ listStyle: "none", margin: 0 }}>
          {!filter && history.length > 0 && (
            <li>
              <button
                className="lib-item"
                aria-current={view.name === "recent" ? "page" : undefined}
                onClick={() => navigate({ name: "recent" })}
                title={collapsed ? "Baru saja diputar" : undefined}
                aria-label={collapsed ? "Baru saja diputar" : undefined}
              >
                <span className="lib-item__art">
                  <Clock3 size={20} aria-hidden />
                </span>
                <span className="lib-item__meta hide-collapsed">
                  <span className="lib-item__title" style={{ display: "block" }}>
                    Baru saja diputar
                  </span>
                  <span className="lib-item__sub" style={{ display: "block" }}>
                    {history.length} lagu
                  </span>
                </span>
              </button>
            </li>
          )}
          {items.map((it) => {
            const active = isActive(view, it.view);
            return (
              <li key={it.key}>
                <button
                  className="lib-item"
                  aria-current={active ? "page" : undefined}
                  onClick={() => navigate(it.view)}
                  onContextMenu={(e) => {
                    if (it.local) {
                      e.preventDefault();
                      openMenu({ kind: "localPlaylist", playlistId: it.local }, { x: e.clientX, y: e.clientY });
                    } else if (it.saved) {
                      e.preventDefault();
                      const { savedAt: _ignored, ...rest } = it.saved;
                      void _ignored;
                      openMenu({ kind: "collection", item: rest }, { x: e.clientX, y: e.clientY });
                    }
                  }}
                  title={collapsed ? it.title : undefined}
                  aria-label={collapsed ? `${it.title}, ${it.sub}` : undefined}
                >
                  {it.kind === "liked" ? (
                    <span className="lib-item__art is-liked">
                      <Heart size={20} fill="currentColor" aria-hidden />
                    </span>
                  ) : (
                    <Artwork
                      src={it.art}
                      kind={it.kind}
                      className={`lib-item__art ${it.round ? "is-round" : ""}`}
                      size={48}
                    />
                  )}
                  <span className="lib-item__meta hide-collapsed">
                    <span className="lib-item__title" style={{ display: "block" }}>
                      {it.title}
                    </span>
                    <span className="lib-item__sub" style={{ display: "block" }}>
                      {it.sub}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
          {items.length === 0 && filter && (
            <li className="hide-collapsed" style={{ padding: 16, color: "var(--text-2)", fontSize: "var(--fs-13)" }}>
              {filter === "artists"
                ? "Simpan artis dari halaman artis untuk melihatnya di sini."
                : filter === "albums"
                  ? "Simpan album dari halaman album untuk melihatnya di sini."
                  : "Belum ada playlist."}
            </li>
          )}
        </ul>
      </div>
    </nav>
  );
}
