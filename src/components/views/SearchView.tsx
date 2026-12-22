"use client";

import React, { useEffect, useMemo, useState } from "react";
import { SearchX } from "lucide-react";
import { useResource } from "@/lib/api";
import { cleanSubtitle, isPlayable, shelfItemToTrack } from "@/lib/music";
import { storage } from "@/lib/storage";
import { useRouter } from "@/lib/router";
import type { Shelf, Track } from "@/types/music";
import { useAppUI } from "../AppUI";
import { usePageMeta } from "../layout/PageMeta";
import { SearchBox } from "../layout/SearchBox";
import { ShelfCards } from "../music/MediaCard";
import { MusicSection, ShelfSection } from "../music/MusicSection";
import { TrackList, highlight } from "../music/SongRow";
import { EmptyState, ErrorState, RailSkeleton, RowsSkeleton } from "../ui/States";

const FILTERS = [
  { id: "", label: "Semua" },
  { id: "song", label: "Lagu" },
  { id: "video", label: "Video" },
  { id: "album", label: "Album" },
  { id: "artist", label: "Artis" },
  { id: "playlist", label: "Playlist" },
  { id: "audius", label: "Putar di latar" },
];

const POPULAR_SEARCHES = [
  "Tulus",
  "Nadin Amizah",
  "Hindia",
  "Bernadya",
  "Juicy Luicy",
  "DJ TikTok Viral",
  "Lagu Galau 2026",
  "Taylor Swift",
  "NewJeans",
  "Lofi Indonesia",
];

// Flat, muted tones (no gradients or emoji). Each tile is a real search query.
const GENRES: { label: string; q: string; color: string }[] = [
  { label: "Pop Indonesia", q: "Pop Indonesia Hits", color: "#8c3b2a" },
  { label: "DJ & Remix TikTok", q: "DJ Remix TikTok Viral", color: "#6b2f4a" },
  { label: "Chill & Lofi", q: "Chill Lofi Beats", color: "#2f5566" },
  { label: "Galau & Akustik", q: "Lagu Galau Akustik", color: "#4b3f6b" },
  { label: "Workout", q: "Workout Gym Music", color: "#7a4a1e" },
  { label: "Indie Indonesia", q: "Indie Indonesia", color: "#2f5d4a" },
  { label: "R&B & Soul", q: "RnB Soul Mix", color: "#55315e" },
  { label: "Hip-Hop & Rap", q: "Hip Hop Rap Hits", color: "#6e5520" },
  { label: "Fokus & Belajar", q: "Focus Instrumental Piano", color: "#2b4a6e" },
  { label: "Jazz Malam", q: "Relaxing Jazz", color: "#3b4250" },
  { label: "EDM & Dance", q: "EDM Dance Hits", color: "#6a2c3c" },
  { label: "K-Pop", q: "K-Pop Top Hits", color: "#5e3360" },
  { label: "J-Pop & Anime", q: "J-Pop Anime Hits", color: "#25566b" },
  { label: "Rock & Alternatif", q: "Rock Alternative Hits", color: "#6b2a2a" },
  { label: "Dangdut & Koplo", q: "Dangdut Koplo Terbaru", color: "#3d5e2a" },
  { label: "Nostalgia 90-an", q: "Lagu Indonesia 90an", color: "#6e4a24" },
  { label: "Hits 2000-an", q: "Lagu Pop Indonesia 2000an", color: "#24564f" },
  { label: "Tidur & Hujan", q: "Sleep Ambient Rain", color: "#2a3560" },
  { label: "Pesta", q: "Party Club Dance", color: "#5c2c62" },
  { label: "Reggae & Ska", q: "Reggae Santai", color: "#4f5a22" },
];

function Browse() {
  const { navigate } = useRouter();
  const [recent, setRecent] = useState<string[]>([]);
  const charts = useResource<{ shelves: Shelf[] }>("/api/charts", 30 * 60_000);
  useEffect(() => setRecent(storage.getRecentSearches()), []);
  const go = (q: string) => {
    setRecent(storage.pushRecentSearch(q));
    navigate({ name: "search", q });
  };

  return (
    <>
      {recent.length > 0 && (
        <section className="section" aria-labelledby="recent-h">
          <div className="section__head">
            <h2 className="section__title" id="recent-h">
              Pencarian terakhir
            </h2>
            <button
              className="link-btn"
              onClick={() => {
                storage.clearRecentSearches();
                setRecent([]);
              }}
            >
              Hapus riwayat
            </button>
          </div>
          <div className="chip-row" style={{ flexWrap: "wrap" }}>
            {recent.map((r) => (
              <button key={r} className="chip" onClick={() => go(r)}>
                {r}
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="section" aria-labelledby="popular-h">
        <div className="section__head">
          <h2 className="section__title" id="popular-h">
            Pencarian populer
          </h2>
        </div>
        <div className="chip-row" style={{ flexWrap: "wrap" }}>
          {POPULAR_SEARCHES.map((q) => (
            <button key={q} className="chip" onClick={() => go(q)}>
              {q}
            </button>
          ))}
        </div>
      </section>

      {charts.loading && !charts.data && <RailSkeleton count={5} />}
      {charts.data?.shelves?.[0] && (
        <ShelfSection shelf={charts.data.shelves[0]} title="Lagi ngetren" subtitle={charts.data.shelves[0].title} action={
            <button className="link-btn" onClick={() => navigate({ name: "charts" })}>
              Lihat semua
            </button>
          }
        />
      )}

      <section className="section" aria-labelledby="genre-h">
        <div className="section__head">
          <h2 className="section__title" id="genre-h">
            Jelajahi genre & suasana
          </h2>
        </div>
        <div className="genre-grid">
          {GENRES.map((g) => (
            <button key={g.label} className="genre" style={{ background: g.color }} onClick={() => go(g.q)}>
              {g.label}
            </button>
          ))}
        </div>
      </section>
    </>
  );
}

function ResultShelf({ shelf, q, full }: { shelf: Shelf; q: string; full: boolean }) {
  const playable = shelf.items.filter(isPlayable);
  const allPlayable = playable.length === shelf.items.length;
  if (!shelf.items.length) return null;

  if (allPlayable) {
    const tracks = playable.slice(0, full ? 50 : 5).map((item) => ({ ...shelfItemToTrack(item), artist: cleanSubtitle(item) }));
    return (
      <section className="section" aria-label={shelf.title}>
        <div className="section__head">
          <h2 className="section__title">{shelf.title}</h2>
        </div>
        <TrackList tracks={tracks} showIndex={false} query={q} label={shelf.title} />
      </section>
    );
  }

  if (full) {
    return (
      <section className="section" aria-label={shelf.title}>
        <div className="section__head">
          <h2 className="section__title">{shelf.title}</h2>
        </div>
        <div className="card-grid">
          <ShelfCards items={shelf.items} />
        </div>
      </section>
    );
  }

  return (
    <MusicSection title={shelf.title}>
      <ShelfCards items={shelf.items.map((i) => ({ ...i, title: i.title }))} />
    </MusicSection>
  );
}

function Results({ q, filter }: { q: string; filter: string }) {
  const onlyAudius = filter === "audius";
  const params = new URLSearchParams({ q });
  if (filter) params.set("filter", filter);
  const res = useResource<{ shelves: Shelf[] }>(onlyAudius ? null : `/api/search?${params.toString()}`, 5 * 60_000);
  const audius = useResource<{ tracks: Track[] }>(
    onlyAudius || !filter ? `/api/audius?mode=search&q=${encodeURIComponent(q)}` : null,
    5 * 60_000
  );
  const audiusTracks = (audius.data?.tracks || []).slice(0, onlyAudius ? 50 : 5);
  const main = onlyAudius ? audius : res;
  const shelves = useMemo(() => (res.data?.shelves || []).filter((s) => s.items.length > 0), [res.data]);

  if (main.loading && !main.data) {
    return (
      <div aria-busy="true" aria-live="polite">
        <span className="sr-only">Mencari “{q}”…</span>
        <div className="skel skel-line" style={{ width: 120, height: 20, margin: "8px 0 16px" }} />
        <RowsSkeleton count={5} />
        <div style={{ height: 24 }} />
        <RailSkeleton count={5} />
      </div>
    );
  }
  if (main.error) return <ErrorState message={main.error} onRetry={main.reload} />;
  if (!shelves.length && !audiusTracks.length) {
    return (
      <EmptyState
        icon={<SearchX size={40} />}
        title={`Tidak ada hasil untuk “${q}”`}
        body="Periksa ejaan, coba kata kunci lain, atau pilih filter “Semua”."
      />
    );
  }

  return (
    <div aria-live="polite">
      <span className="sr-only">Hasil pencarian untuk {q}</span>
      {shelves.map((s, i) => (
        <ResultShelf key={`${s.title}-${i}`} shelf={s} q={q} full={Boolean(filter)} />
      ))}
      {audiusTracks.length > 0 && (
        <section className="section" aria-label="Bisa diputar di latar belakang">
          <div className="section__head">
            <div>
              <h2 className="section__title">Bisa diputar di latar belakang</h2>
              <p className="section__sub">Dari Audius, tetap jalan saat layar dikunci</p>
            </div>
          </div>
          <TrackList tracks={audiusTracks} showIndex={false} query={q} label="Hasil Audius" />
        </section>
      )}
    </div>
  );
}

export function SearchView() {
  const { view, navigate } = useRouter();
  const { isMobile } = useAppUI();
  const q = view.name === "search" ? (view.q || "").trim() : "";
  const filter = view.name === "search" ? view.filter || "" : "";
  usePageMeta(q ? `Cari: ${q}` : "Cari");

  return (
    <div>
      {isMobile && (
        <div className="page-head" style={{ paddingBottom: 16 }}>
          <h1 className="page-title" style={{ marginBottom: 16 }}>
            Cari
          </h1>
          <SearchBox />
        </div>
      )}

      {q ? (
        <>
          <div className="chip-row" role="group" aria-label="Filter hasil" style={{ marginBottom: 24, paddingTop: isMobile ? 0 : 8 }}>
            {FILTERS.map((f) => (
              <button
                key={f.id || "all"}
                className="chip"
                aria-pressed={filter === f.id}
                onClick={() => navigate({ name: "search", q, filter: f.id || undefined }, { replace: true })}
              >
                {f.label}
              </button>
            ))}
          </div>
          <Results q={q} filter={filter} />
        </>
      ) : (
        <div style={{ paddingTop: isMobile ? 0 : 8 }}>
          {!isMobile && <h1 className="sr-only">Cari</h1>}
          <Browse />
        </div>
      )}
    </div>
  );
}

export { highlight };
