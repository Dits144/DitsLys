"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, Sparkles, X } from "lucide-react";
import { usePlayer } from "@/context/PlayerContext";
import { useLocalMusic, withLocalCovers } from "@/lib/localMusic";
import { cleanArtist } from "@/lib/music";
import { storage } from "@/lib/storage";
import type { PlayStats, Track } from "@/types/music";
import { Artwork } from "../ui/Artwork";
import { useFocusTrap } from "../ui/Dialog";
import { SharePreview } from "../ui/SharePreview";

const MIN_PLAYS = 5;

/** Banner that opens the recap. Hidden until there is something to tell. */
export function RecapBanner() {
  const { history } = usePlayer();
  const [stats, setStats] = useState<PlayStats | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => setStats(storage.getStats()), [history]);
  if (!stats || stats.totalPlays < MIN_PLAYS) return null;
  return (
    <>
      <button className="recap-banner" onClick={() => setOpen(true)}>
        <Sparkles size={24} aria-hidden />
        <span>
          <strong>Kilas Balik kamu</strong>
          <span>Artis dan lagu yang paling sering kamu putar</span>
        </span>
        <ChevronRight size={20} aria-hidden />
      </button>
      {open && <Recap stats={stats} onClose={() => setOpen(false)} />}
    </>
  );
}

function Recap({ stats, onClose }: { stats: PlayStats; onClose: () => void }) {
  const own = useLocalMusic().tracks;
  const [slide, setSlide] = useState(0);
  const ref = useRef<HTMLDivElement | null>(null);
  useFocusTrap(ref, onClose);

  const { songs, artists } = useMemo(() => {
    const all = Object.values(stats.trackCounts).sort((a, b) => b.count - a.count);
    const byArtist = new Map<string, { name: string; count: number; cover: Track }>();
    for (const { track, count } of all) {
      const name = cleanArtist(track.artist);
      const hit = byArtist.get(name.toLowerCase());
      if (hit) hit.count += count;
      else byArtist.set(name.toLowerCase(), { name, count, cover: track });
    }
    const top = all.slice(0, 5);
    const covers = withLocalCovers(top.map((s) => s.track), own);
    return {
      songs: top.map((s, i) => ({ track: covers[i], count: s.count })),
      artists: [...byArtist.values()].sort((a, b) => b.count - a.count).slice(0, 5),
    };
  }, [stats, own]);

  const minutes = Math.round(stats.minutesListened);
  const num = (n: number) => n.toLocaleString("id-ID");
  const slides = [
    <>
      <p>Sejauh ini kamu sudah mendengarkan</p>
      <h2 className="recap__big">{num(minutes)} menit</h2>
      <p>
        {num(stats.totalPlays)} kali putar dari {num(Object.keys(stats.trackCounts).length)} lagu berbeda.
      </p>
    </>,
    artists[0] && (
      <>
        <p>Artis teratasmu</p>
        <Artwork src={artists[0].cover.thumbnail} className="recap__art" eager />
        <h2 className="recap__name">{artists[0].name}</h2>
        <ol className="recap__list">
          {artists.map((a) => (
            <li key={a.name}>
              <span>{a.name}</span>
              <span className="tnum">{num(a.count)}×</span>
            </li>
          ))}
        </ol>
      </>
    ),
    songs[0] && (
      <>
        <p>Lagu yang paling sering kamu putar</p>
        <Artwork src={songs[0].track.thumbnail} className="recap__art" eager />
        <h2 className="recap__name">{songs[0].track.title}</h2>
        <ol className="recap__list">
          {songs.map((s) => (
            <li key={s.track.id}>
              <span>{s.track.title}</span>
              <span className="tnum">{num(s.count)}×</span>
            </li>
          ))}
        </ol>
      </>
    ),
    songs[0] && (
      <SharePreview
        image={{
          cover: songs[0].track.thumbnail,
          kicker: "Kilas Balik DitsLys",
          lines: [`${num(minutes)} menit mendengarkan`],
          rows: [
            { heading: "Artis teratas", items: artists.map((a) => a.name) },
            { heading: "Lagu teratas", items: songs.map((s) => s.track.title) },
          ],
          title: songs[0].track.title,
          subtitle: cleanArtist(songs[0].track.artist),
        }}
        name="kilas-balik-ditslys.png"
        alt="Ringkasan Kilas Balik"
      />
    ),
  ].filter(Boolean);
  const last = slides.length - 1;

  return createPortal(
    <div
      ref={ref}
      className="recap"
      role="dialog"
      aria-modal="true"
      aria-label="Kilas Balik"
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") setSlide((s) => Math.min(last, s + 1));
        else if (e.key === "ArrowLeft") setSlide((s) => Math.max(0, s - 1));
        else return;
        e.stopPropagation();
        e.preventDefault();
      }}
    >
      <div className="recap__top">
        <div className="recap__bars" aria-hidden>
          {slides.map((_, i) => (
            <span key={i} className={i <= slide ? "is-on" : ""} />
          ))}
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="Tutup Kilas Balik">
          <X size={24} />
        </button>
      </div>
      <div className="recap__slide" key={slide} aria-live="polite">
        {slides[slide]}
      </div>
      <div className="recap__nav">
        <button className="btn btn--ghost" onClick={() => setSlide(slide - 1)} disabled={slide === 0}>
          <ChevronLeft size={18} aria-hidden /> Kembali
        </button>
        <button className="btn btn--primary" onClick={() => (slide === last ? onClose() : setSlide(slide + 1))} data-autofocus>
          {slide === last ? "Selesai" : "Lanjut"}
        </button>
      </div>
    </div>,
    document.body
  );
}
