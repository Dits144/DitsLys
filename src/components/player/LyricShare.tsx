"use client";

import React, { useState } from "react";
import { createPortal } from "react-dom";
import type { LyricLine, Track } from "@/types/music";
import { cleanArtist } from "@/lib/music";
import { Dialog } from "../ui/Dialog";
import { SharePreview } from "../ui/SharePreview";

const MAX = 4;

/** Pick up to four neighbouring lines and share them as a picture. */
export function LyricShare({ track, lyrics, start, onClose }: { track: Track; lyrics: LyricLine[]; start: number; onClose: () => void }) {
  const lines = lyrics.map((l) => l.text).filter(Boolean);
  const first = Math.max(0, lyrics.slice(0, Math.max(0, start) + 1).filter((l) => l.text).length - 1);
  const [range, setRange] = useState<[number, number]>([first, first]);
  const [preview, setPreview] = useState(false);
  const [from, to] = range;

  const tap = (i: number) => {
    if (i === from - 1 && to - i < MAX) setRange([i, to]);
    else if (i === to + 1 && i - from < MAX) setRange([from, i]);
    else if (i === from && from < to) setRange([from + 1, to]);
    else if (i === to && from < to) setRange([from, to - 1]);
    else setRange([i, i]);
  };

  return createPortal(
    <Dialog
      title={preview ? "Bagikan lirik" : "Pilih lirik"}
      description={preview ? undefined : `Pilih sampai ${MAX} baris yang berurutan.`}
      onClose={onClose}
      actions={
        <>
          <button className="btn btn--ghost" onClick={preview ? () => setPreview(false) : onClose}>
            {preview ? "Kembali" : "Batal"}
          </button>
          {preview ? (
            <button className="btn btn--outline" onClick={onClose}>
              Selesai
            </button>
          ) : (
            <button className="btn btn--primary" onClick={() => setPreview(true)}>
              Lanjut
            </button>
          )}
        </>
      }
    >
      {preview ? (
        <SharePreview
          image={{ cover: track.thumbnail, kicker: "DitsLys", lines: lines.slice(from, to + 1), title: track.title, subtitle: cleanArtist(track.artist) }}
          name="lirik-ditslys.png"
          alt={`Gambar lirik ${track.title}`}
        />
      ) : (
        <div className="lyric-pick" role="group" aria-label="Baris lirik">
          {lines.map((text, i) => (
            <button
              key={i}
              ref={i === first ? (el) => el?.scrollIntoView({ block: "center" }) : undefined}
              aria-pressed={i >= from && i <= to}
              onClick={() => tap(i)}
            >
              {text}
            </button>
          ))}
        </div>
      )}
    </Dialog>,
    document.body
  );
}
