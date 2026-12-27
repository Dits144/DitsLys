"use client";

import React, { useEffect, useMemo, useState } from "react";
import { FileMusic, Heart } from "lucide-react";
import { usePlayer } from "@/context/PlayerContext";
import { useResource } from "@/lib/api";
import { greeting } from "@/lib/music";
import { isLocal, useLocalMusic } from "@/lib/localMusic";
import { useRouter } from "@/lib/router";
import type { Shelf, Track } from "@/types/music";
import { useAppUI } from "../AppUI";
import { usePageMeta } from "../layout/PageMeta";
import { MediaCard, usePlayCollection } from "../music/MediaCard";
import { MusicSection, ShelfSection } from "../music/MusicSection";
import { InstallBanner } from "../SplashAndInstall";
import { Artwork } from "../ui/Artwork";
import { ErrorState, RailSkeleton, Eq } from "../ui/States";

function TrackCards({ tracks }: { tracks: Track[] }) {
  const { currentTrack, isPlaying, playTrack, togglePlay } = usePlayer();
  const { openMenu } = useAppUI();
  return (
    <>
      {tracks.map((t, i) => {
        const current = currentTrack?.id === t.id;
        const onPlay = () => (current ? togglePlay() : playTrack(t, tracks));
        return (
          <MediaCard
            key={`${t.id}-${i}`}
            item={{ id: t.id, type: "song", title: t.title, subtitle: t.artist, thumbnail: t.thumbnail }}
            isCurrent={current}
            isPlaying={isPlaying}
            onOpen={onPlay}
            onPlay={onPlay}
            onMenu={(e) => {
              e.preventDefault();
              openMenu({ kind: "track", track: t }, { x: e.clientX, y: e.clientY });
            }}
          />
        );
      })}
    </>
  );
}

type Shortcut = { key: string; title: string; art: React.ReactNode; onOpen: () => void; current?: boolean; label: string };

/** Quick access: liked songs, your playlists and saved albums first, then recent tracks. */
function Shortcuts() {
  const { currentTrack, isPlaying, playTrack, togglePlay, favorites, playlists, saved, history } = usePlayer();
  const { navigate } = useRouter();
  const { isMobile } = useAppUI();
  const max = isMobile ? 6 : 8;
  const list: Shortcut[] = [];
  if (favorites.length)
    list.push({
      key: "liked",
      title: "Lagu yang Disukai",
      label: "Buka Lagu yang Disukai",
      art: (
        <span className="shortcut__ph" style={{ display: "grid", placeItems: "center", background: "var(--accent)", color: "var(--on-accent)" }}>
          <Heart size={22} fill="currentColor" aria-hidden />
        </span>
      ),
      onOpen: () => navigate({ name: "liked" }),
    });
  for (const p of playlists.slice(0, 2))
    list.push({ key: p.id, title: p.name, label: `Buka playlist ${p.name}`, art: <Artwork src={p.tracks[0]?.thumbnail} kind="playlist" size={56} />, onOpen: () => navigate({ name: "playlist", id: p.id }) });
  for (const s of saved.filter((x) => x.type !== "artist").slice(0, 2))
    list.push({ key: s.id, title: s.title, label: `Buka ${s.title}`, art: <Artwork src={s.thumbnail} kind={s.type} size={56} />, onOpen: () => navigate({ name: "browse", id: s.id }) });
  for (const t of history) {
    if (list.length >= max) break;
    const current = currentTrack?.id === t.id;
    list.push({
      key: t.id,
      title: t.title,
      current,
      label: current && isPlaying ? `Jeda ${t.title}` : `Putar ${t.title} oleh ${t.artist}`,
      art: <Artwork src={t.thumbnail} size={56} />,
      onOpen: () => (current ? togglePlay() : playTrack(t, history)),
    });
  }
  if (list.length < 4) return null;
  return (
    <section aria-label="Akses cepat" className="shortcuts">
      {list.slice(0, max).map((s) => (
        <button key={s.key} className={`shortcut ${s.current ? "is-current" : ""}`} onClick={s.onOpen} aria-label={s.label}>
          {s.art}
          <span className="shortcut__title">{s.title}</span>
          {s.current && <Eq playing={isPlaying} />}
        </button>
      ))}
    </section>
  );
}

export function HomeView() {
  const { history, currentTrack, saved } = usePlayer();
  const { navigate } = useRouter();
  const { play: playCollection, busyId } = usePlayCollection();
  const [hello, setHello] = useState("Selamat datang");
  usePageMeta("Beranda", currentTrack?.thumbnail || history[0]?.thumbnail);

  useEffect(() => setHello(greeting()), []);

  const home = useResource<{ shelves: Shelf[] }>("/api/home", 10 * 60_000);
  const charts = useResource<{ shelves: Shelf[] }>("/api/charts", 30 * 60_000);
  const mine = useLocalMusic();
  const seed = history.find((t) => !isLocal(t.id)); // recommendations need a YouTube song
  const mix = useResource<{ tracks: Track[] }>(
    seed ? `/api/next?videoId=${encodeURIComponent(seed.id)}` : null,
    15 * 60_000
  );
  const mixTracks = useMemo(() => (mix.data?.tracks || []).filter((t) => t.id !== seed?.id).slice(0, 20), [mix.data, seed?.id]);
  const savedArtists = saved.filter((s) => s.type === "artist");
  const trending = charts.data?.shelves?.[0];

  return (
    <div>
      <InstallBanner />
      <div className="page-head">
        <h1 className="page-title">{hello}</h1>
      </div>

      <Shortcuts />

      {mine.tracks.length > 0 ? (
        <MusicSection
          title="Musik Saya"
          subtitle="Tetap jalan saat layar dikunci"
          action={
            <button className="link-btn" onClick={() => navigate({ name: "mymusic" })}>
              Lihat semua
            </button>
          }
        >
          <TrackCards tracks={mine.tracks.slice(0, 20)} />
        </MusicSection>
      ) : (
        <button className="btn btn--outline" style={{ marginBottom: 24 }} onClick={() => navigate({ name: "mymusic" })}>
          <FileMusic size={18} aria-hidden /> Putar file musikmu di latar belakang
        </button>
      )}

      {/* Reserve the slot while loading so later sections don't jump (CLS). */}
      {seed && mix.loading && !mix.data && <RailSkeleton withSub />}
      {mixTracks.length > 0 && seed && (
        <MusicSection title="Mix untukmu" subtitle={`Berdasarkan “${seed.title}”`}>
          <TrackCards tracks={mixTracks} />
        </MusicSection>
      )}

      {history.length > 0 && (
        <MusicSection
          title="Baru saja diputar"
          action={
            <button className="link-btn" onClick={() => navigate({ name: "recent" })}>
              Lihat semua
            </button>
          }
        >
          <TrackCards tracks={history.slice(0, 20)} />
        </MusicSection>
      )}

      {charts.loading && !charts.data && <RailSkeleton withSub />}
      {trending && trending.items.length > 0 && (
        <ShelfSection shelf={trending} title="Lagi ngetren" subtitle={trending.title} action={
            <button className="link-btn" onClick={() => navigate({ name: "charts" })}>
              Lihat semua
            </button>
          }
        />
      )}

      {savedArtists.length > 0 && (
        <MusicSection title="Artis yang kamu simpan">
          {savedArtists.map((a) => (
            <MediaCard
              key={a.id}
              item={{ id: a.id, type: "artist", title: a.title, subtitle: "Artis", thumbnail: a.thumbnail }}
              busy={busyId === a.id}
              onOpen={() => navigate({ name: "browse", id: a.id })}
              onPlay={() => playCollection(a.id)}
            />
          ))}
        </MusicSection>
      )}

      {home.loading && !home.data && (
        <>
          <RailSkeleton />
          <RailSkeleton />
          <RailSkeleton round count={6} />
        </>
      )}
      {home.error && !home.data && <ErrorState message={home.error} onRetry={home.reload} />}
      {home.data?.shelves?.map((s, i) => (
        <ShelfSection key={`${s.title}-${i}`} shelf={s} />
      ))}
    </div>
  );
}
