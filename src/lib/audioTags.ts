/** Reads title, artist, album and cover from MP3 (ID3v2) and M4A/MP4 files. */
export interface AudioTags {
  title?: string;
  artist?: string;
  album?: string;
  cover?: Blob;
}

const MAX_TAG_BYTES = 24 * 1024 * 1024;

async function bytes(file: Blob, start: number, end: number): Promise<Uint8Array> {
  return new Uint8Array(await file.slice(start, end).arrayBuffer());
}

const ascii = (b: Uint8Array, at: number, len: number) => String.fromCharCode(...b.subarray(at, at + len));
const u32 = (b: Uint8Array, at: number) => ((b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]) >>> 0;
const syncsafe = (b: Uint8Array, at: number) => (b[at] << 21) | (b[at + 1] << 14) | (b[at + 2] << 7) | b[at + 3];
const image = (data: Uint8Array, type: string) => new Blob([data.slice().buffer], { type });

function id3Text(b: Uint8Array): string {
  const enc = ["windows-1252", "utf-16", "utf-16be", "utf-8"][b[0]] || "utf-8";
  let body = b.subarray(1);
  let label = enc;
  if (enc === "utf-16" && body[0] === 0xfe && body[1] === 0xff) {
    label = "utf-16be";
    body = body.subarray(2);
  }
  // ID3v2.4 separates several values with a zero character.
  return new TextDecoder(label).decode(body).split("\0").filter(Boolean).join(", ").trim();
}

function id3Picture(b: Uint8Array, v22: boolean): Blob | undefined {
  let at = 1;
  let mime = "image/jpeg";
  if (v22) {
    if (ascii(b, 1, 3) === "PNG") mime = "image/png";
    at = 4;
  } else {
    const end = b.indexOf(0, 1);
    if (end < 0) return undefined;
    mime = ascii(b, 1, end - 1) || mime;
    if (!mime.includes("/")) mime = `image/${mime.toLowerCase()}`;
    at = end + 1;
  }
  at += 1; // picture type
  if (b[0] === 1 || b[0] === 2) {
    while (at + 1 < b.length && (b[at] !== 0 || b[at + 1] !== 0)) at += 2;
    at += 2;
  } else {
    while (at < b.length && b[at] !== 0) at += 1;
    at += 1;
  }
  return at < b.length ? image(b.subarray(at), mime) : undefined;
}

function removeUnsync(b: Uint8Array): Uint8Array {
  const out = new Uint8Array(b.length);
  let n = 0;
  for (let i = 0; i < b.length; i++) {
    out[n++] = b[i];
    if (b[i] === 0xff && b[i + 1] === 0) i++;
  }
  return out.subarray(0, n);
}

async function readId3(file: Blob, head: Uint8Array): Promise<AudioTags> {
  const major = head[3];
  const flags = head[5];
  const size = syncsafe(head, 6);
  if (size > MAX_TAG_BYTES) return {};
  let b = await bytes(file, 10, 10 + size);
  if (flags & 0x80 && major < 4) b = removeUnsync(b);
  let at = 0;
  if (flags & 0x40 && major > 2) at = major === 4 ? syncsafe(b, 0) : u32(b, 0) + 4;
  const v22 = major === 2;
  const idLen = v22 ? 3 : 4;
  const headLen = v22 ? 6 : 10;
  const tags: AudioTags = {};
  while (at + headLen <= b.length && b[at] !== 0) {
    const id = ascii(b, at, idLen);
    const len = v22 ? (b[at + 3] << 16) | (b[at + 4] << 8) | b[at + 5] : major === 4 ? syncsafe(b, at + 4) : u32(b, at + 4);
    if (len <= 0 || at + headLen + len > b.length) break;
    let data = b.subarray(at + headLen, at + headLen + len);
    if (major === 4) {
      const f = b[at + 9];
      if (f & 0x01) data = data.subarray(4); // data length indicator
      if (f & 0x02) data = removeUnsync(data);
    }
    if (id === "TIT2" || id === "TT2") tags.title = id3Text(data);
    else if (id === "TPE1" || id === "TP1") tags.artist = id3Text(data);
    else if (id === "TALB" || id === "TAL") tags.album = id3Text(data);
    else if ((id === "APIC" || id === "PIC") && !tags.cover) tags.cover = id3Picture(data, v22);
    at += headLen + len;
  }
  return tags;
}

/** Yields the boxes directly inside b[from, to). */
function* boxes(b: Uint8Array, from: number, to: number): Generator<{ type: string; start: number; end: number }> {
  let at = from;
  while (at + 8 <= to) {
    const size = u32(b, at);
    if (size < 8 || at + size > to) return;
    yield { type: ascii(b, at + 4, 4), start: at + 8, end: at + size };
    at += size;
  }
}

async function readMp4(file: Blob): Promise<AudioTags> {
  const tags: AudioTags = {};
  let at = 0;
  while (at + 8 <= file.size) {
    const h = await bytes(file, at, at + 16);
    let size = u32(h, 0);
    if (size === 1) size = u32(h, 8) * 2 ** 32 + u32(h, 12);
    if (size === 0) size = file.size - at;
    if (size < 8) break;
    if (ascii(h, 4, 4) !== "moov") {
      at += size;
      continue;
    }
    if (size > MAX_TAG_BYTES) break;
    const b = await bytes(file, at, at + size);
    const find = (type: string, from: number, to: number) => [...boxes(b, from, to)].find((x) => x.type === type);
    const udta = find("udta", 8, b.length);
    const meta = udta && find("meta", udta.start, udta.end);
    const ilst = meta && find("ilst", meta.start + 4, meta.end);
    if (!ilst) break;
    for (const item of boxes(b, ilst.start, ilst.end)) {
      const data = find("data", item.start, item.end);
      if (!data) continue;
      const value = b.subarray(data.start + 8, data.end);
      if (item.type === "\u00a9nam") tags.title = new TextDecoder().decode(value).trim();
      else if (item.type === "\u00a9ART") tags.artist = new TextDecoder().decode(value).trim();
      else if (item.type === "\u00a9alb") tags.album = new TextDecoder().decode(value).trim();
      else if (item.type === "covr") tags.cover = image(value, u32(b, data.start) === 14 ? "image/png" : "image/jpeg");
    }
    break;
  }
  return tags;
}

export async function readTags(file: Blob): Promise<AudioTags> {
  try {
    const head = await bytes(file, 0, 12);
    if (ascii(head, 0, 3) === "ID3") return await readId3(file, head);
    if (ascii(head, 4, 4) === "ftyp") return await readMp4(file);
  } catch {
    // damaged tags: the file name is used instead
  }
  return {};
}
