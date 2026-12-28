"use client";

import React, { useEffect, useState } from "react";
import { Loader2, Share2 } from "lucide-react";
import { usePlayer } from "@/context/PlayerContext";
import { renderShareImage, shareImage, type ShareImage } from "@/lib/canvas";

/** Shows the picture that will be shared. It is made beforehand: phones only open the share sheet right after a tap. */
export function SharePreview({ image, name, alt }: { image: ShareImage; name: string; alt: string }) {
  const { showIslandToast } = usePlayer();
  const [made, setMade] = useState<{ blob: Blob; url: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const key = JSON.stringify(image);

  useEffect(() => {
    let url = "";
    let gone = false;
    setFailed(false);
    renderShareImage(JSON.parse(key))
      .then((blob) => {
        if (gone) return;
        url = URL.createObjectURL(blob);
        setMade({ blob, url });
      })
      .catch(() => !gone && setFailed(true));
    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [key]);

  return (
    <div className="share-preview">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {made ? <img src={made.url} alt={alt} /> : <div className="share-preview__wait">{failed ? "Gambar gagal dibuat" : <Loader2 className="spin" aria-label="Membuat gambar" />}</div>}
      <button
        className="btn btn--primary"
        disabled={!made}
        onClick={() => made && shareImage(made.blob, name).catch(() => showIslandToast("Gambar gagal dibagikan"))}
      >
        <Share2 size={16} aria-hidden /> Bagikan gambar
      </button>
    </div>
  );
}
