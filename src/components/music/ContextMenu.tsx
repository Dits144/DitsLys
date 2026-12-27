"use client";

import React, { useLayoutEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Bookmark,
  ExternalLink,
  Heart,
  ListEnd,
  ListMusic,
  ListPlus,
  ListStart,
  Mic2,
  Pencil,
  Play,
  Plus,
  Share2,
  Trash2,
} from "lucide-react";
import { usePlayer } from "@/context/PlayerContext";
import { isLocal } from "@/lib/localMusic";
import { useRouter } from "@/lib/router";
import { useAppUI, type MenuTarget } from "../AppUI";
import { useFocusTrap } from "../ui/Dialog";
import { Artwork } from "../ui/Artwork";

/**
 * One menu for every "more" action. Desktop: popover at the pointer / button.
 * Mobile: bottom sheet. Every item maps to an existing player/library function.
 */
export function ContextMenu() {
  const { menu, closeMenu, isMobile } = useAppUI();
  if (!menu) return null;
  return (
    <MenuSurface key={JSON.stringify(menu.anchor) + menuKey(menu.target)} target={menu.target} anchor={isMobile ? null : menu.anchor} onClose={closeMenu} />
  );
}

function menuKey(t: MenuTarget): string {
  if (t.kind === "track") return `t:${t.track.id}`;
  if (t.kind === "collection") return `c:${t.item.id}`;
  return `p:${t.playlistId}`;
}

function MenuSurface({
  target,
  anchor,
  onClose,
}: {
  target: MenuTarget;
  anchor: { x: number; y: number } | null;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const [page, setPage] = useState<"main" | "playlists">("main");
  useFocusTrap(ref, onClose);

  useLayoutEffect(() => {
    if (!anchor || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    const pad = 8;
    let left = anchor.x;
    let top = anchor.y;
    if (left + r.width > window.innerWidth - pad) left = Math.max(pad, anchor.x - r.width);
    if (top + r.height > window.innerHeight - pad) top = Math.max(pad, window.innerHeight - r.height - pad);
    setPos({ left, top });
  }, [anchor, page]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = Array.from(ref.current?.querySelectorAll<HTMLElement>(".menu__item") || []);
    const i = items.indexOf(document.activeElement as HTMLElement);
    const next = e.key === "ArrowDown" ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
    items[next]?.focus();
  };

  const body = <MenuBody target={target} page={page} setPage={setPage} onClose={onClose} sheet={!anchor} />;

  if (!anchor) {
    return (
      <div className="overlay sheet-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
        <div ref={ref} className="sheet" role="menu" aria-label="Pilihan" tabIndex={-1} onKeyDown={onKeyDown}>
          <div className="sheet__grab" aria-hidden />
          {body}
        </div>
      </div>
    );
  }

  return (
    <>
      <div
        style={{ position: "fixed", inset: 0, zIndex: 119 }}
        onMouseDown={onClose}
        onContextMenu={(e) => {
          e.preventDefault();
          onClose();
        }}
      />
      <div
        ref={ref}
        className="menu"
        role="menu"
        aria-label="Pilihan"
        tabIndex={-1}
        onKeyDown={onKeyDown}
        style={{ left: pos?.left ?? anchor.x, top: pos?.top ?? anchor.y, visibility: pos ? "visible" : "hidden" }}
      >
        {body}
      </div>
    </>
  );
}

function Item({
  icon,
  label,
  onSelect,
  tone,
}: {
  icon: React.ReactNode;
  label: string;
  onSelect: () => void;
  tone?: "accent" | "danger";
}) {
  return (
    <button role="menuitem" className={`menu__item ${tone ? `is-${tone}` : ""}`} onClick={onSelect}>
      {icon}
      <span>{label}</span>
    </button>
  );
}

function MenuBody({
  target,
  page,
  setPage,
  onClose,
  sheet,
}: {
  target: MenuTarget;
  page: "main" | "playlists";
  setPage: (p: "main" | "playlists") => void;
  onClose: () => void;
  sheet: boolean;
}) {
  const player = usePlayer();
  const { navigate, view } = useRouter();
  const { prompt, confirm } = useAppUI();

  if (target.kind === "track") {
    const { track, playlistId } = target;
    const fav = player.isFavorite(track.id);

    if (page === "playlists") {
      return (
        <>
          <button role="menuitem" className="menu__item menu__back" onClick={() => setPage("main")}>
            <ArrowLeft size={18} aria-hidden />
            <span>Tambahkan ke playlist</span>
          </button>
          <div className="menu__sep" />
          <Item
            icon={<Plus size={18} aria-hidden />}
            label="Playlist baru"
            onSelect={async () => {
              onClose();
              const name = await prompt({
                title: "Buat playlist",
                label: "Nama playlist",
                placeholder: "Playlist saya",
                confirmLabel: "Buat",
              });
              if (name) {
                player.createPlaylist(name, track);
                player.showIslandToast(`Ditambahkan ke ${name}`);
              }
            }}
          />
          {player.playlists.map((pl) => (
            <Item
              key={pl.id}
              icon={<ListMusic size={18} aria-hidden />}
              label={pl.name}
              onSelect={() => {
                const already = pl.tracks.some((t) => t.id === track.id);
                if (!already) player.addTrackToPlaylist(pl.id, track);
                player.showIslandToast(already ? `Sudah ada di ${pl.name}` : `Ditambahkan ke ${pl.name}`);
                onClose();
              }}
            />
          ))}
        </>
      );
    }

    return (
      <>
        {sheet && (
          <div className="menu__head">
            <Artwork src={track.thumbnail} className="row__art" size={48} />
            <div style={{ minWidth: 0 }}>
              <div className="row__title" style={{ fontSize: "var(--fs-14)" }}>
                {track.title}
              </div>
              <div className="row__sub">{track.artist}</div>
            </div>
          </div>
        )}
        <Item
          icon={<Heart size={18} fill={fav ? "currentColor" : "none"} aria-hidden />}
          tone={fav ? "accent" : undefined}
          label={fav ? "Hapus dari Lagu yang Disukai" : "Simpan ke Lagu yang Disukai"}
          onSelect={() => {
            player.toggleFavorite(track);
            onClose();
          }}
        />
        <Item
          icon={<ListPlus size={18} aria-hidden />}
          label="Tambahkan ke playlist"
          onSelect={() => setPage("playlists")}
        />
        {playlistId && (
          <Item
            icon={<Trash2 size={18} aria-hidden />}
            label="Hapus dari playlist ini"
            onSelect={() => {
              player.removeTrackFromPlaylist(playlistId, track.id);
              player.showIslandToast("Dihapus dari playlist");
              onClose();
            }}
          />
        )}
        <div className="menu__sep" />
        <Item
          icon={<ListStart size={18} aria-hidden />}
          label="Putar berikutnya"
          onSelect={() => {
            player.playNextInQueue(track);
            onClose();
          }}
        />
        <Item
          icon={<ListEnd size={18} aria-hidden />}
          label="Tambahkan ke antrean"
          onSelect={() => {
            player.addToQueue(track);
            onClose();
          }}
        />
        <div className="menu__sep" />
        {track.artistId && (
          <Item
            icon={<Mic2 size={18} aria-hidden />}
            label="Buka artis"
            onSelect={() => {
              onClose();
              player.setNowPlayingOpen(false);
              navigate({ name: "browse", id: track.artistId! });
            }}
          />
        )}
        {isLocal(track.id) ? (
          <Item
            icon={<Trash2 size={18} aria-hidden />}
            tone="danger"
            label="Hapus dari Musik Saya"
            onSelect={async () => {
              onClose();
              const ok = await confirm({
                title: `Hapus “${track.title}”?`,
                body: "Salinan lagu di DitsLys akan dihapus dari perangkat ini. File aslimu di aplikasi File tidak berubah.",
                confirmLabel: "Hapus",
                danger: true,
              });
              if (!ok) return;
              await player.deleteLocalTrack(track.id).then(
                () => player.showIslandToast("Dihapus dari Musik Saya"),
                () => player.showIslandToast("Lagu tidak bisa dihapus. Coba lagi.")
              );
            }}
          />
        ) : (
        <Item
          icon={<Share2 size={18} aria-hidden />}
          label={sheet && typeof navigator !== "undefined" && "share" in navigator ? "Bagikan" : "Salin link lagu"}
          onSelect={async () => {
            const url = `${window.location.origin}/?song=${encodeURIComponent(track.id)}`;
            onClose();
            if (sheet && navigator.share) {
              await navigator.share({ title: track.title, text: track.artist, url }).catch(() => {});
              return;
            }
            try {
              await navigator.clipboard.writeText(url);
              player.showIslandToast("Link disalin");
            } catch {
              player.showIslandToast("Link tidak bisa disalin di browser ini");
            }
          }}
        />
        )}
      </>
    );
  }

  if (target.kind === "collection") {
    const { item } = target;
    const savedNow = player.isSaved(item.id);
    return (
      <>
        <Item
          icon={<ExternalLink size={18} aria-hidden />}
          label="Buka"
          onSelect={() => {
            onClose();
            navigate({ name: "browse", id: item.id });
          }}
        />
        <Item
          icon={<Bookmark size={18} fill={savedNow ? "currentColor" : "none"} aria-hidden />}
          tone={savedNow ? "accent" : undefined}
          label={savedNow ? "Hapus dari Koleksi" : "Simpan ke Koleksi"}
          onSelect={() => {
            player.toggleSaved(item);
            player.showIslandToast(savedNow ? "Dihapus dari Koleksi" : "Disimpan ke Koleksi");
            onClose();
          }}
        />
      </>
    );
  }

  const pl = player.playlists.find((p) => p.id === target.playlistId);
  if (!pl) return null;
  return (
    <>
      <Item
        icon={<Play size={18} aria-hidden />}
        label="Putar"
        onSelect={() => {
          if (pl.tracks[0]) player.playTrack(pl.tracks[0], pl.tracks);
          onClose();
        }}
      />
      <Item
        icon={<Pencil size={18} aria-hidden />}
        label="Ubah nama"
        onSelect={async () => {
          onClose();
          const name = await prompt({
            title: "Ubah nama playlist",
            label: "Nama playlist",
            initial: pl.name,
            confirmLabel: "Simpan",
          });
          if (name) player.renamePlaylist(pl.id, name);
        }}
      />
      <div className="menu__sep" />
      <Item
        icon={<Trash2 size={18} aria-hidden />}
        tone="danger"
        label="Hapus playlist"
        onSelect={async () => {
          onClose();
          const ok = await confirm({
            title: `Hapus “${pl.name}”?`,
            body: `Playlist ini berisi ${pl.tracks.length} lagu dan akan dihapus dari perangkat ini. Tindakan ini tidak bisa dibatalkan.`,
            confirmLabel: "Hapus",
            danger: true,
          });
          if (ok) {
            player.deletePlaylist(pl.id);
            player.showIslandToast("Playlist dihapus");
            if (view.name === "playlist" && view.id === pl.id) navigate({ name: "library" }, { replace: true });
          }
        }}
      />
    </>
  );
}
