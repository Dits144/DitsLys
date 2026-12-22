"use client";

import { useEffect, useState } from "react";

/**
 * Samples an average, slightly darkened colour from an artwork image.
 * External YouTube images go through the same-origin /api/thumb proxy so the
 * canvas isn't tainted. Results are memoised per URL.
 */
const memo = new Map<string, string>();

const PROXY_HOSTS = new Set(["i.ytimg.com", "yt3.googleusercontent.com", "lh3.googleusercontent.com", "yt3.ggpht.com"]);

function sameOriginSrc(src: string): string | null {
  if (!src) return null;
  if (src.startsWith("/")) return src;
  try {
    const u = new URL(src);
    if (typeof window !== "undefined" && u.origin === window.location.origin) return src;
    if (u.protocol === "https:" && PROXY_HOSTS.has(u.hostname)) {
      return `/api/thumb?url=${encodeURIComponent(src)}`;
    }
    if (u.protocol === "https:") return src; // Audius artwork: loaded with CORS below
  } catch {
    // ignore
  }
  return null;
}

function toHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h * 60, s, l];
}

function fromHsl(h: number, s: number, l: number): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let rgb: [number, number, number] = [0, 0, 0];
  if (h < 60) rgb = [c, x, 0];
  else if (h < 120) rgb = [x, c, 0];
  else if (h < 180) rgb = [0, c, x];
  else if (h < 240) rgb = [0, x, c];
  else if (h < 300) rgb = [x, 0, c];
  else rgb = [c, 0, x];
  return [Math.round((rgb[0] + m) * 255), Math.round((rgb[1] + m) * 255), Math.round((rgb[2] + m) * 255)];
}

function sample(src: string): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = "async";
    img.crossOrigin = "anonymous"; // hosts without CORS fail to load and fall back to the default
    img.onload = () => {
      try {
        const size = 24;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);
        // Weight saturated pixels more so the result isn't muddy grey.
        let r = 0,
          g = 0,
          b = 0,
          w = 0;
        for (let i = 0; i < data.length; i += 4) {
          const [, s, l] = toHsl(data[i], data[i + 1], data[i + 2]);
          const weight = 0.2 + s * (1 - Math.abs(l - 0.5) * 1.6);
          r += data[i] * weight;
          g += data[i + 1] * weight;
          b += data[i + 2] * weight;
          w += weight;
        }
        if (w === 0) return resolve(null);
        const [h, s] = toHsl(r / w, g / w, b / w);
        // Clamp into a dark, readable band so white text always passes contrast.
        const [R, G, B] = fromHsl(h, Math.min(s, 0.55), 0.26);
        resolve(`${R}, ${G}, ${B}`);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export function useArtworkColor(src: string | undefined | null, fallback = "34, 36, 42"): string {
  const [color, setColor] = useState<string>(() => (src && memo.get(src)) || fallback);

  useEffect(() => {
    if (!src) {
      setColor(fallback);
      return;
    }
    const hit = memo.get(src);
    if (hit) {
      setColor(hit);
      return;
    }
    const safe = sameOriginSrc(src);
    if (!safe) return;
    let alive = true;
    sample(safe).then((c) => {
      if (!c) return;
      memo.set(src, c);
      if (alive) setColor(c);
    });
    return () => {
      alive = false;
    };
  }, [src, fallback]);

  return color;
}
