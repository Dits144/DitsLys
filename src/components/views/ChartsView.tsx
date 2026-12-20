"use client";

import React from "react";
import { useResource } from "@/lib/api";
import { cleanSubtitle, isPlayable, shelfItemToTrack } from "@/lib/music";
import type { Shelf } from "@/types/music";
import { usePageMeta } from "../layout/PageMeta";
import { ShelfSection } from "../music/MusicSection";
import { TrackList } from "../music/SongRow";
import { ErrorState, RailSkeleton } from "../ui/States";

export function ChartsView() {
  usePageMeta("Tangga lagu");
  const res = useResource<{ shelves: Shelf[] }>("/api/charts", 30 * 60_000);

  return (
    <div>
      <div className="page-head">
        <h1 className="page-title">Tangga lagu</h1>
        <p className="page-sub">Yang paling banyak diputar di YouTube Music Indonesia</p>
      </div>
      {res.loading && !res.data && (
        <>
          <RailSkeleton />
          <RailSkeleton />
        </>
      )}
      {res.error && !res.data && <ErrorState message={res.error} onRetry={res.reload} />}
      {res.data?.shelves?.map((s, i) => {
        const allSongs = s.items.length > 0 && s.items.every(isPlayable);
        if (allSongs) {
          const tracks = s.items.slice(0, 20).map((it) => ({ ...shelfItemToTrack(it), artist: cleanSubtitle(it) }));
          return (
            <section className="section" key={`${s.title}-${i}`} aria-label={s.title}>
              <div className="section__head">
                <h2 className="section__title">{s.title}</h2>
              </div>
              <TrackList tracks={tracks} label={s.title} />
            </section>
          );
        }
        return <ShelfSection key={`${s.title}-${i}`} shelf={s} />;
      })}
    </div>
  );
}
