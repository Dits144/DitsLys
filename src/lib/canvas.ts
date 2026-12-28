/** Same-origin URL for artwork so the canvas isn't tainted. */
export function proxied(src: string): string {
  if (!src || src.startsWith("/")) return src;
  try {
    const u = new URL(src);
    if (["i.ytimg.com", "yt3.googleusercontent.com", "lh3.googleusercontent.com", "yt3.ggpht.com"].includes(u.hostname)) {
      return `/api/thumb?url=${encodeURIComponent(src)}`;
    }
  } catch {
    // ignore
  }
  return src;
}

export function wrapText(ctx: CanvasRenderingContext2D, text: string, max: number, maxLines: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > max) {
      out.push(line);
      line = word;
    } else line = next;
  }
  if (line) out.push(line);
  if (out.length > maxLines) {
    out.length = maxLines;
    out[maxLines - 1] += "…";
  }
  return out;
}

export const SHARE_W = 1080;
export const SHARE_H = 1350;

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = proxied(src);
  });
}

function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const scale = Math.min(img.naturalWidth / w, img.naturalHeight / h);
  const sw = w * scale;
  const sh = h * scale;
  ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, x, y, w, h);
}

export interface ShareImage {
  cover: string;
  /** Small line above the main text. */
  kicker: string;
  lines: string[];
  /** Numbered rows under the main text. */
  rows?: { heading: string; items: string[] }[];
  title: string;
  subtitle: string;
}

/** Portrait picture for stories and chats: main text over a dimmed cover, the song or a summary below. */
export async function renderShareImage(o: ShareImage): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = SHARE_W;
  canvas.height = SHARE_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  const font = getComputedStyle(document.body).fontFamily;
  const pad = 88;
  const w = SHARE_W - pad * 2;
  const cover = await loadImage(o.cover);
  ctx.fillStyle = "#16171b";
  ctx.fillRect(0, 0, SHARE_W, SHARE_H);
  if (cover) {
    ctx.globalAlpha = 0.22;
    drawCover(ctx, cover, 0, 0, SHARE_W, SHARE_H);
    ctx.globalAlpha = 1;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(pad, SHARE_H - 88 - 132, 132, 132, 16);
    ctx.clip();
    drawCover(ctx, cover, pad, SHARE_H - 88 - 132, 132, 132);
    ctx.restore();
  }

  ctx.fillStyle = "#ff7a59";
  ctx.font = `800 36px ${font}`;
  ctx.fillText(o.kicker, pad, 124, w);

  // Largest size at which the main text fits above the rows and the footer.
  const bottom = o.rows ? 470 : SHARE_H - 300;
  let size = 84;
  let wrapped: string[] = [];
  for (; size >= 40; size -= 4) {
    ctx.font = `800 ${size}px ${font}`;
    wrapped = o.lines.flatMap((l) => wrapText(ctx, l, w, 6));
    if (wrapped.length * size * 1.25 <= bottom - 170) break;
  }
  ctx.fillStyle = "#ffffff";
  wrapped.forEach((l, i) => ctx.fillText(l, pad, 170 + (i + 0.85) * size * 1.25, w));

  const col = (w - 48) / 2;
  o.rows?.forEach((r, c) => {
    const x = pad + c * (col + 48);
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.font = `700 32px ${font}`;
    ctx.fillText(r.heading, x, 560, col);
    ctx.fillStyle = "#ffffff";
    ctx.font = `700 34px ${font}`;
    r.items.forEach((t, i) => wrapText(ctx, `${i + 1}. ${t}`, col, 2).forEach((l, j) => ctx.fillText(l, x, 626 + i * 96 + j * 40, col)));
  });

  const tx = cover ? pad + 164 : pad;
  const tw = SHARE_W - pad - tx;
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 38px ${font}`;
  ctx.fillText(wrapText(ctx, o.title, tw, 1)[0] || "", tx, SHARE_H - 166, tw);
  ctx.fillStyle = "rgba(255,255,255,0.7)";
  ctx.font = `600 32px ${font}`;
  ctx.fillText(wrapText(ctx, o.subtitle, tw, 1)[0] || "", tx, SHARE_H - 116, tw);

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("canvas"))), "image/png"));
}

/** System share sheet when it takes pictures, otherwise a download. */
export async function shareImage(blob: Blob, name: string): Promise<void> {
  const file = new File([blob], name, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) throw err;
    }
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
