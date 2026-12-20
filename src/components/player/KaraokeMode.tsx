"use client";

import React, { useMemo, useRef } from "react";
import { Mic2, Minus, Pause, Play, Plus, SkipBack, SkipForward, X } from "lucide-react";
import { usePlayer, useProgressSelector } from "@/context/PlayerContext";
import { useArtworkColor } from "@/lib/color";
import type { LyricLine, LyricWord } from "@/types/music";
import { useAppUI } from "../AppUI";
import { useFocusTrap } from "../ui/Dialog";
import { SeekBar } from "./PlayerParts";

/**
 * Karaoke mode: big centred lines that fill word by word as the song plays.
 * Uses real word timings when the lyrics have them; otherwise spreads the line's
 * time across its words by length (what karaoke machines do).
 */

type TimedWord = { text: string; start: number; end: number };

function lineWords(line: LyricLine, nextStart: number): TimedWord[] {
  // Don't stretch a short line across a long instrumental gap.
  const end = Math.min(nextStart, line.timeSec + Math.max(1.5, line.text.length * 0.12));
  if (line.words && line.words.length) {
    return line.words.map((w: LyricWord, i: number, arr) => ({
      text: w.text.trim(),
      start: w.timeSec,
      end: i + 1 < arr.length ? arr[i + 1].timeSec : end,
    }));
  }
  const words = line.text.split(/\s+/).filter(Boolean);
  const total = words.reduce((n, w) => n + w.length + 1, 0);
  const span = Math.max(0.3, end - line.timeSec);
  let t = line.timeSec;
  return words.map((w) => {
    const d = (span * (w.length + 1)) / total;
    const out = { text: w, start: t, end: t + d };
    t += d;
    return out;
  });
}

function findIndex(lines: LyricLine[], t: number): number {
  let lo = 0;
  let hi = lines.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (t >= lines[mid].timeSec) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans;
}

function ActiveLine({ words, now }: { words: TimedWord[]; now: number }) {
  return (
    <p className="kara__line kara__line--active">
      {words.map((w, i) => {
        const p = now >= w.end ? 1 : now <= w.start ? 0 : (now - w.start) / (w.end - w.start);
        return (
          <span key={i} className="kara__word" style={{ ["--p" as string]: `${Math.round(p * 100)}%` } as React.CSSProperties}>
            {w.text}
            {i < words.length - 1 ? " " : ""}
          </span>
        );
      })}
    </p>
  );
}

function Countdown({ secondsLeft }: { secondsLeft: number }) {
  // Three dots light up over the last three seconds before singing resumes.
  return (
    <div className="kara__dots" aria-hidden>
      {[3, 2, 1].map((n) => (
        <span key={n} className={secondsLeft <= n ? "is-on" : ""} />
      ))}
    </div>
  );
}

function Stage() {
  const { lyrics, lyricOffset } = usePlayer();
  // 20 updates/s is plenty for a smooth fill (with a short CSS transition).
  const now = useProgressSelector((p) => Math.round((p.currentTime + lyricOffset) * 20) / 20);
  const idx = findIndex(lyrics, now);
  const line = idx >= 0 ? lyrics[idx] : null;
  const nextIdx = lyrics.findIndex((l, i) => i > idx && l.text !== "");
  const next = nextIdx >= 0 ? lyrics[nextIdx] : null;
  const nextStart = idx + 1 < lyrics.length ? lyrics[idx + 1].timeSec : line ? line.timeSec + 6 : 0;

  const words = useMemo(() => (line && line.text ? lineWords(line, nextStart) : []), [line, nextStart]);
  const lineDone = words.length > 0 && now > words[words.length - 1].end + 0.6;
  const inGap = !line || line.text === "" || lineDone;
  const secondsToNext = next ? next.timeSec - now : Infinity;

  if (inGap) {
    return (
      <div className="kara__stage" aria-live="off">
        {idx < 0 && next ? <p className="kara__hint">Bersiap…</p> : <p className="kara__hint">♪</p>}
        {next && secondsToNext <= 3.2 && <Countdown secondsLeft={secondsToNext} />}
        {next && <p className="kara__line kara__line--next">{next.text}</p>}
      </div>
    );
  }

  return (
    <div className="kara__stage">
      <ActiveLine words={words} now={now} />
      {next && <p className="kara__line kara__line--next">{next.text}</p>}
    </div>
  );
}

export function KaraokeMode() {
  const { karaokeOpen, setKaraokeOpen } = useAppUI();
  if (!karaokeOpen) return null;
  return <KaraokeInner onClose={() => setKaraokeOpen(false)} />;
}

function KaraokeInner({ onClose }: { onClose: () => void }) {
  const {
    currentTrack,
    lyrics,
    plainLyrics,
    lyricsLoading,
    lyricsNote,
    karaoke,
    toggleKaraoke,
    lyricOffset,
    adjustLyricOffset,
    resetLyricOffset,
    isPlaying,
    togglePlay,
    nextTrack,
    prevTrack,
  } = usePlayer();
  const ref = useRef<HTMLDivElement | null>(null);
  const tint = useArtworkColor(currentTrack?.thumbnail);
  useFocusTrap(ref, onClose);

  const synced = lyrics.some((l) => l.text);

  return (
    <div
      ref={ref}
      className="kara"
      role="dialog"
      aria-modal="true"
      aria-label={`Mode karaoke${currentTrack ? `: ${currentTrack.title}` : ""}`}
      style={{ ["--fs-tint" as string]: tint } as React.CSSProperties}
    >
      <div className="kara__top">
        <button className="icon-btn" onClick={onClose} aria-label="Tutup mode karaoke" data-autofocus>
          <X size={22} />
        </button>
        <div className="kara__song">
          <div className="kara__title">{currentTrack?.title || "Mode karaoke"}</div>
          <div className="kara__artist">{currentTrack?.artist}</div>
        </div>
        <button className="chip" aria-pressed={karaoke} onClick={toggleKaraoke} title="Ganti audio ke versi tanpa vokal (jika tersedia)">
          <Mic2 size={14} aria-hidden /> Tanpa vokal
        </button>
      </div>

      {lyricsLoading ? (
        <div className="kara__stage">
          <p className="kara__hint">Mencari lirik…</p>
        </div>
      ) : synced ? (
        <Stage />
      ) : (
        <div className="kara__stage kara__stage--plain">
          <p className="kara__hint" style={{ marginBottom: 16 }}>
            {plainLyrics ? "Lirik lagu ini belum tersinkron, jadi ditampilkan biasa." : "Lirik untuk lagu ini belum tersedia."}
          </p>
          {plainLyrics && <div className="kara__plain">{plainLyrics}</div>}
        </div>
      )}

      <div className="kara__bottom">
        {synced && (
          <div className="kara__sync" role="group" aria-label="Sinkronisasi lirik">
            <span className="kara__sync-label">{lyricsNote ? "Lirik kurang pas?" : "Sinkron"}</span>
            <button className="icon-btn icon-btn--sm" onClick={() => adjustLyricOffset(-0.5)} aria-label="Lirik lebih lambat 0,5 detik">
              <Minus size={16} />
            </button>
            <button className="kara__offset tnum" onClick={resetLyricOffset} disabled={lyricOffset === 0} aria-label="Setel ulang sinkronisasi">
              {lyricOffset === 0 ? "0" : `${lyricOffset > 0 ? "+" : ""}${String(lyricOffset).replace(".", ",")}`} dtk
            </button>
            <button className="icon-btn icon-btn--sm" onClick={() => adjustLyricOffset(0.5)} aria-label="Lirik lebih cepat 0,5 detik">
              <Plus size={16} />
            </button>
          </div>
        )}
        <SeekBar large />
        <div className="kara__controls">
          <button className="icon-btn" onClick={prevTrack} aria-label="Sebelumnya">
            <SkipBack size={26} fill="currentColor" />
          </button>
          <button className="play-btn play-btn--lg" onClick={togglePlay} aria-label={isPlaying ? "Jeda" : "Putar"}>
            {isPlaying ? <Pause size={26} fill="currentColor" /> : <Play size={26} fill="currentColor" style={{ marginLeft: 3 }} />}
          </button>
          <button className="icon-btn" onClick={nextTrack} aria-label="Berikutnya">
            <SkipForward size={26} fill="currentColor" />
          </button>
        </div>
      </div>
    </div>
  );
}
