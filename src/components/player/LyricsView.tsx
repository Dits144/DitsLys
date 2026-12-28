"use client";

import React, { useEffect, useRef, useState } from "react";
import { Loader2, Mic2, MicVocal, Share2 } from "lucide-react";
import { useAppUI } from "../AppUI";
import { usePlayer, useProgressSelector } from "@/context/PlayerContext";
import type { LyricLine } from "@/types/music";
import { LyricShare } from "./LyricShare";

function activeIndex(lines: LyricLine[], t: number): number {
  let lo = 0;
  let hi = lines.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (t >= lines[mid].timeSec - 0.15) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans;
}

/** Index of the current lyric line; components re-render only when it changes. */
export function useActiveLyricIndex(): number {
  const { lyrics, lyricOffset } = usePlayer();
  return useProgressSelector((p) => (lyrics.length ? activeIndex(lyrics, p.currentTime + lyricOffset) : -1));
}

export function LyricsView({ scrollRef }: { scrollRef: React.RefObject<HTMLElement | null> }) {
  const {
    currentTrack,
    lyrics,
    plainLyrics,
    lyricsLoading,
    lyricsSource,
    lyricOffset,
    adjustLyricOffset,
    resetLyricOffset,
    seekTo,
    karaoke,
    toggleKaraoke,
    lyricsNote,
  } = usePlayer();
  const { setKaraokeOpen } = useAppUI();
  const active = useActiveLyricIndex();
  const lineRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const userScrollUntil = useRef(0);
  const [sharing, setSharing] = useState(false);

  // Pause auto-follow for a few seconds after the listener scrolls manually.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const hold = () => {
      userScrollUntil.current = Date.now() + 3500;
    };
    el.addEventListener("wheel", hold, { passive: true });
    el.addEventListener("touchmove", hold, { passive: true });
    return () => {
      el.removeEventListener("wheel", hold);
      el.removeEventListener("touchmove", hold);
    };
  }, [scrollRef]);

  useEffect(() => {
    const container = scrollRef.current;
    const line = lineRefs.current[active];
    if (!container || !line || Date.now() < userScrollUntil.current) return;
    const cRect = container.getBoundingClientRect();
    const lRect = line.getBoundingClientRect();
    const target = container.scrollTop + (lRect.top - cRect.top) - container.clientHeight * 0.3;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    container.scrollTo({ top: target, behavior: reduce ? "auto" : "smooth" });
  }, [active, scrollRef]);

  if (!currentTrack) return null;

  return (
    <div>
      <div className="lyrics-tools">
        {lyrics.length > 0 && (
          <div className="offset" role="group" aria-label="Sinkronisasi lirik">
            <button onClick={() => adjustLyricOffset(-0.5)} aria-label="Lirik lebih lambat 0,5 detik">
              −0,5 dtk
            </button>
            <button
              onClick={resetLyricOffset}
              aria-label="Setel ulang sinkronisasi lirik"
              disabled={lyricOffset === 0}
              className="tnum"
            >
              {lyricOffset === 0 ? "Sinkron" : `${lyricOffset > 0 ? "+" : ""}${String(lyricOffset).replace(".", ",")} dtk`}
            </button>
            <button onClick={() => adjustLyricOffset(0.5)} aria-label="Lirik lebih cepat 0,5 detik">
              +0,5 dtk
            </button>
          </div>
        )}
        {lyrics.length > 0 && (
          <button className="chip" onClick={() => setKaraokeOpen(true)}>
            <MicVocal size={14} aria-hidden /> Mode karaoke
          </button>
        )}
        {lyrics.some((l) => l.text) && (
          <button className="chip" onClick={() => setSharing(true)}>
            <Share2 size={14} aria-hidden /> Bagikan lirik
          </button>
        )}
        <button className="chip" aria-pressed={karaoke} onClick={toggleKaraoke} title="Ganti audio ke versi tanpa vokal (jika tersedia)">
          <Mic2 size={14} aria-hidden /> Tanpa vokal
        </button>
        {lyricsSource !== "none" && !lyricsLoading && (
          <span style={{ fontSize: "var(--fs-12)", color: "var(--text-3)" }}>
            {lyricsSource === "lrclib-synced" ? "Lirik dari LRCLIB" : lyricsSource === "ytmusic" ? "Lirik dari YouTube Music" : ""}
          </span>
        )}
      </div>

      {sharing && <LyricShare key={currentTrack.id} track={currentTrack} lyrics={lyrics} start={active} onClose={() => setSharing(false)} />}

      {!lyricsLoading && lyricsNote && <p className="lyrics-note">{lyricsNote}</p>}

      {lyricsLoading && (
        <div className="state" aria-live="polite">
          <Loader2 size={24} className="spin" aria-hidden />
          <p>Mencari lirik…</p>
        </div>
      )}

      {!lyricsLoading && lyrics.length > 0 && (
        <div className="lyrics">
          {lyrics.map((line, i) => (
            <button
              key={`${line.timeSec}-${i}`}
              ref={(el) => {
                lineRefs.current[i] = el;
              }}
              className={`lyric ${line.text ? "" : "lyric--gap"} ${i === active ? "is-active" : i < active ? "is-past" : ""}`}
              onClick={() => seekTo(Math.max(0, line.timeSec - lyricOffset))}
              aria-current={i === active ? "true" : undefined}
            >
              {line.text || <span aria-label="Bagian instrumental">♪ ♪ ♪</span>}
            </button>
          ))}
        </div>
      )}

      {!lyricsLoading && lyrics.length === 0 && plainLyrics && <div className="lyrics-plain">{plainLyrics}</div>}

      {!lyricsLoading && lyrics.length === 0 && !plainLyrics && (
        <div className="state">
          <p className="state__title">Lirik belum tersedia</p>
          <p className="state__body">Lagu ini belum punya lirik di LRCLIB atau YouTube Music. Versi remix dan live sering tidak terindeks.</p>
        </div>
      )}
    </div>
  );
}

/** Single line under the title — used in the mobile fullscreen player. */
export function CurrentLyricLine({ onOpen }: { onOpen: () => void }) {
  const { lyrics } = usePlayer();
  const active = useActiveLyricIndex();
  const text = active >= 0 ? lyrics[active]?.text : null;
  if (!text) return null;
  return (
    <button
      onClick={onOpen}
      style={{
        textAlign: "left",
        color: "var(--text-2)",
        fontWeight: 700,
        whiteSpace: "nowrap",
        overflow: "hidden",
        textOverflow: "ellipsis",
        minHeight: 24,
      }}
      aria-label={`Lirik saat ini: ${text}. Buka lirik`}
    >
      {text}
    </button>
  );
}
