"use client";

import React, { useEffect, useMemo, useState } from "react";
import { ListPlus, Plus, RefreshCw } from "lucide-react";
import { usePlayer } from "@/context/PlayerContext";
import { getJSON, useResource } from "@/lib/api";
import { dailySeeds } from "@/lib/dailyMix";
import { isLocal } from "@/lib/localMusic";
import { cleanArtist } from "@/lib/music";
import { useRouter } from "@/lib/router";
import { storage } from "@/lib/storage";
import type { LocalPlaylist, Track } from "@/types/music";
import { usePageMeta } from "../layout/PageMeta";
import { MediaCard } from "../music/MediaCard";
import { MusicSection } from "../music/MusicSection";
import { SongRow, TrackList } from "../music/SongRow";
import { Artwork } from "../ui/Artwork";
import { EmptyState, ErrorState, RowsSkeleton } from "../ui/States";
import { Hero, PlayActions } from "./Collection";

const TTL = 60 * 60_000;
const nextUrl = (id: string) => `/api/next?videoId=${encodeURIComponent(id)}`;
const withSeed = (seed: Track, tracks: Track[]) => [seed, ...tracks.filter((t) => t.id !== seed.id)];

function useDailySeeds(): Track[] | null {
  const { history, favorites } = usePlayer();
  const [seeds, setSeeds] = useState<Track[] | null>(null);
  useEffect(() => setSeeds(dailySeeds(storage.getStats(), favorites)), [history, favorites]);
  return seeds;
}

export function DailyMixes() {
  const seeds = useDailySeeds();
  const { playTrack, showIslandToast } = usePlayer();
  const { navigate } = useRouter();
  const [busy, setBusy] = useState("");
  if (!seeds || seeds.length < 2) return null;

  const play = async (seed: Track) => {
    setBusy(seed.id);
    try {
      const { tracks } = await getJSON<{ tracks: Track[] }>(nextUrl(seed.id), { ttlMs: TTL });
      playTrack(seed, withSeed(seed, tracks));
    } catch {
      showIslandToast("Gagal memuat mix. Coba lagi.");
    } finally {
      setBusy("");
    }
  };

  return (
    <MusicSection title="Mix Harian" subtitle="Dari artis yang sering kamu putar, ganti setiap hari">
      {seeds.map((s, i) => (
        <MediaCard
          key={s.id}
          item={{ id: s.id, type: "playlist", title: `Mix Harian ${i + 1}`, subtitle: `${cleanArtist(s.artist)} dan sejenisnya`, thumbnail: s.thumbnail }}
          busy={busy === s.id}
          onOpen={() => navigate({ name: "mix", id: s.id })}
          onPlay={() => play(s)}
        />
      ))}
    </MusicSection>
  );
}

export function MixView({ id }: { id: string }) {
  const seeds = useDailySeeds();
  const { navigate } = useRouter();
  const { createPlaylist, addTrackToPlaylist, showIslandToast } = usePlayer();
  const n = seeds?.findIndex((s) => s.id === id) ?? -1;
  const seed = seeds?.[n];
  const title = `Mix Harian ${n + 1}`;
  const mix = useResource<{ tracks: Track[] }>(seed ? nextUrl(id) : null, TTL);
  const tracks = useMemo(() => (seed && mix.data ? withSeed(seed, mix.data.tracks) : []), [seed, mix.data]);
  usePageMeta(seed ? title : "Mix Harian", seed?.thumbnail);

  if (!seeds) return null;
  if (!seed)
    return (
      <EmptyState
        title="Mix ini sudah berganti"
        body="Mix Harian diperbarui setiap hari."
        action={
          <button className="btn btn--primary" onClick={() => navigate({ name: "home" })}>
            Lihat mix hari ini
          </button>
        }
      />
    );

  const save = () => {
    const pl = createPlaylist(`${title}, ${cleanArtist(seed.artist)}`, tracks[0]);
    tracks.slice(1).forEach((t) => addTrackToPlaylist(pl.id, t));
    showIslandToast("Disimpan ke Koleksi");
    navigate({ name: "playlist", id: pl.id });
  };

  return (
    <div>
      <Hero
        art={<Artwork src={seed.thumbnail} kind="playlist" className="hero__art" iconSize={48} eager />}
        kind="Mix Harian"
        title={title}
        sub={`${cleanArtist(seed.artist)} dan sejenisnya`}
      />
      <PlayActions tracks={tracks} label={title}>
        <button className="btn btn--outline btn--sm" onClick={save} disabled={!tracks.length}>
          <ListPlus size={16} aria-hidden /> Simpan jadi playlist
        </button>
      </PlayActions>
      {mix.loading && !mix.data && <RowsSkeleton />}
      {mix.error && !mix.data && <ErrorState message={mix.error} onRetry={mix.reload} />}
      {tracks.length > 0 && <TrackList tracks={tracks} showHeader label={title} />}
    </div>
  );
}

/** Songs that fit a playlist, with an add button. */
export function PlaylistSuggestions({ playlist }: { playlist: LocalPlaylist }) {
  const { addTrackToPlaylist, showIslandToast } = usePlayer();
  const sources = playlist.tracks.filter((t) => !isLocal(t.id));
  // Remembered by id: adding a song must not swap the suggestions.
  const [seedId, setSeedId] = useState(() => sources.at(-1)?.id ?? null);
  const res = useResource<{ tracks: Track[] }>(seedId ? nextUrl(seedId) : null, TTL);
  const have = new Set(playlist.tracks.map((t) => t.id));
  const list = (res.data?.tracks || []).filter((t) => !have.has(t.id)).slice(0, 6);

  const refresh = () => {
    const at = sources.findIndex((t) => t.id === seedId);
    setSeedId(sources[(at + 1) % sources.length].id);
  };

  if (!list.length && !res.loading) return null;
  return (
    <section className="section" style={{ marginTop: 32 }} aria-labelledby="suggest-h">
      <div className="section__head">
        <h2 className="section__title" id="suggest-h">
          Lagu yang disarankan
        </h2>
        {sources.length > 1 && (
          <button className="btn btn--ghost btn--sm" onClick={refresh} disabled={res.loading}>
            <RefreshCw size={16} aria-hidden /> Segarkan
          </button>
        )}
      </div>
      {!list.length ? (
        <RowsSkeleton />
      ) : (
        <div className="tracklist" role="list" aria-label="Lagu yang disarankan">
          {list.map((t, i) => (
            <SongRow
              key={t.id}
              track={t}
              index={i}
              list={list}
              endSlot={
                <button
                  className="icon-btn"
                  onClick={() => {
                    addTrackToPlaylist(playlist.id, t);
                    showIslandToast(`Ditambahkan ke ${playlist.name}`);
                  }}
                  aria-label={`Tambahkan ${t.title} ke ${playlist.name}`}
                >
                  <Plus size={20} />
                </button>
              }
            />
          ))}
        </div>
      )}
    </section>
  );
}
