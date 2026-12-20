"use client";

import React, { useState } from "react";
import { Bookmark, MoreHorizontal } from "lucide-react";
import { usePlayer } from "@/context/PlayerContext";
import { useResource } from "@/lib/api";
import { totalDurationLabel } from "@/lib/music";
import type { BrowseDetail } from "@/types/music";
import { useAppUI } from "../AppUI";
import { usePageMeta } from "../layout/PageMeta";
import { ShelfSection } from "../music/MusicSection";
import { TrackList } from "../music/SongRow";
import { Artwork } from "../ui/Artwork";
import { ErrorState, HeroSkeleton, RowsSkeleton } from "../ui/States";
import { Hero, NoTracks, PlayActions } from "./Collection";

const KIND: Record<BrowseDetail["type"], string> = { artist: "Artis", album: "Album", playlist: "Playlist" };

export function BrowseView({ id }: { id: string }) {
  const res = useResource<BrowseDetail>(`/api/browse?id=${encodeURIComponent(id)}`, 10 * 60_000);
  const d = res.data;
  usePageMeta(d?.title || "", d?.thumbnail);

  if (res.loading && !d) {
    return (
      <div aria-busy="true">
        <HeroSkeleton />
        <RowsSkeleton count={6} />
      </div>
    );
  }
  if (res.error || !d) return <ErrorState message={res.error} onRetry={res.reload} />;
  return <BrowseContent d={d} />;
}

function BrowseContent({ d }: { d: BrowseDetail }) {
  const { isSaved, toggleSaved, showIslandToast } = usePlayer();
  const { openMenu } = useAppUI();
  const [showAll, setShowAll] = useState(false);
  const saved = isSaved(d.id);
  const isArtist = d.type === "artist";
  const tracks = isArtist && !showAll ? d.tracks.slice(0, 5) : d.tracks;
  const duration = totalDurationLabel(d.tracks);
  const collection = { id: d.id, type: d.type, title: d.title, subtitle: d.subtitle, thumbnail: d.thumbnail };

  const subParts = [d.subtitle, !isArtist && d.tracks.length ? `${d.tracks.length} lagu` : "", !isArtist ? duration : ""].filter(Boolean);

  return (
    <div>
      <Hero
        art={<Artwork src={d.thumbnail} alt={`Sampul ${d.title}`} kind={d.type} className={`hero__art ${isArtist ? "is-round" : ""}`} eager iconSize={64} />}
        kind={KIND[d.type]}
        title={d.title}
        sub={subParts.join(" • ")}
        desc={d.description}
      />

      <PlayActions tracks={d.tracks} label={d.title}>
        <button
          className={isArtist ? "btn btn--outline btn--sm" : `icon-btn ${saved ? "is-on" : ""}`}
          style={isArtist ? undefined : { width: 48, height: 48 }}
          onClick={() => {
            toggleSaved(collection);
            showIslandToast(saved ? "Dihapus dari Koleksi" : "Disimpan ke Koleksi");
          }}
          aria-pressed={saved}
          aria-label={isArtist ? undefined : saved ? "Hapus dari Koleksi" : "Simpan ke Koleksi"}
          title={saved ? "Hapus dari Koleksi" : "Simpan ke Koleksi"}
        >
          {isArtist ? (saved ? "Mengikuti" : "Ikuti") : <Bookmark size={24} fill={saved ? "currentColor" : "none"} />}
        </button>
        <button
          className="icon-btn"
          style={{ width: 48, height: 48 }}
          onClick={(e) => openMenu({ kind: "collection", item: collection }, e.currentTarget)}
          aria-label={`Pilihan lain untuk ${d.title}`}
          aria-haspopup="menu"
        >
          <MoreHorizontal size={24} />
        </button>
      </PlayActions>

      {d.tracks.length > 0 ? (
        <section className="section" aria-label={isArtist ? "Lagu populer" : "Daftar lagu"}>
          {isArtist && (
            <div className="section__head">
              <h2 className="section__title">Populer</h2>
            </div>
          )}
          <TrackList tracks={tracks} showHeader={!isArtist} showAlbum={d.type === "playlist"} label={d.title} />
          {isArtist && d.tracks.length > 5 && (
            <button className="link-btn" style={{ marginTop: 8, paddingLeft: 16 }} onClick={() => setShowAll((s) => !s)}>
              {showAll ? "Tampilkan lebih sedikit" : "Lihat lainnya"}
            </button>
          )}
        </section>
      ) : (
        <NoTracks text="Belum ada lagu yang bisa diputar di sini." />
      )}

      {d.shelves.map((s, i) => (
        <ShelfSection key={`${s.title}-${i}`} shelf={s} />
      ))}
    </div>
  );
}
