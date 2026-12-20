"use client";

import React, { useState } from "react";
import { Disc3, Heart, ListMusic, Mic2, Music2 } from "lucide-react";

type Kind = "song" | "video" | "album" | "playlist" | "artist" | "liked";

const FALLBACK_ICON: Record<Kind, React.ComponentType<{ size?: number; "aria-hidden"?: boolean }>> = {
  song: Music2,
  video: Music2,
  album: Disc3,
  playlist: ListMusic,
  artist: Mic2,
  liked: Heart,
};

/**
 * Lazy-loaded image with a typed placeholder when the URL is missing or fails.
 * Width/height are always set so the layout never shifts (CLS).
 */
export function Artwork({
  src,
  alt = "",
  kind = "song",
  className,
  size,
  eager,
  iconSize = 20,
}: {
  src?: string | null;
  alt?: string;
  kind?: Kind;
  className?: string;
  size?: number;
  eager?: boolean;
  iconSize?: number;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const usable = src && src !== "/icon-192.png" && failed !== src;

  if (!usable) {
    const Icon = FALLBACK_ICON[kind];
    return (
      <div
        className={className}
        role={alt ? "img" : undefined}
        aria-label={alt || undefined}
        style={{ width: size, height: size, display: "grid", placeItems: "center", color: "var(--text-3)" }}
      >
        <Icon size={iconSize} aria-hidden />
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      className={className}
      width={size}
      height={size}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      draggable={false}
      onError={() => setFailed(src)}
    />
  );
}
