"use client";

import { useSyncExternalStore } from "react";
import { readTags } from "@/lib/audioTags";
import type { Track } from "@/types/music";

/**
 * "Musik Saya": the listener's own audio files, kept in this browser's IndexedDB.
 * Nothing is uploaded. File addresses are prepared for every song up front, because the next
 * song must be able to start immediately while the phone is locked.
 */
const PREFIX = "local_";
const DB_NAME = "ditslys-music";
const STORE = "tracks";
export const UNKNOWN_ARTIST = "Artis tidak dikenal";

interface StoredTrack {
  id: string;
  title: string;
  artist: string;
  album?: string;
  durationSec?: number;
  addedAt: number;
  fileName: string;
  size: number;
  audio: Blob;
  cover?: Blob;
}

interface Snapshot {
  loaded: boolean;
  /** Set when the browser refuses storage (e.g. some private windows). */
  error: string | null;
  tracks: Track[];
  bytes: number;
}

const EMPTY: Snapshot = { loaded: false, error: null, tracks: [], bytes: 0 };
let snapshot = EMPTY;
const listeners = new Set<() => void>();
const audioUrls = new Map<string, string>();
const files = new Map<string, { name: string; size: number }>();

export function isLocal(id: string | null | undefined): boolean {
  return Boolean(id && id.startsWith(PREFIX));
}

function publish(next: Partial<Snapshot>) {
  snapshot = { ...snapshot, ...next };
  listeners.forEach((l) => l());
}

let dbPromise: Promise<IDBDatabase> | null = null;
function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
      req.onsuccess = () => {
        // Phones may close the database while the app sleeps: open it again next time.
        req.result.onclose = () => (dbPromise = null);
        resolve(req.result);
      };
      req.onerror = () => reject(req.error);
    });
    dbPromise.catch(() => (dbPromise = null));
  }
  return dbPromise;
}

async function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = work(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req.result);
    // tx.error is still empty here; the request says why (e.g. storage full).
    tx.onerror = () => reject(req.error || tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function register(s: StoredTrack): Track {
  audioUrls.set(s.id, URL.createObjectURL(s.audio));
  files.set(s.id, { name: s.fileName, size: s.size });
  return {
    id: s.id,
    title: s.title,
    artist: s.artist,
    album: s.album,
    durationSec: s.durationSec,
    thumbnail: s.cover ? URL.createObjectURL(s.cover) : "/icon-192.png",
  };
}

let loading: Promise<void> | null = null;
export function loadLocalMusic(): Promise<void> {
  if (!loading) {
    loading = run("readonly", (s) => s.getAll() as IDBRequest<StoredTrack[]>)
      .then((all) => {
        all.sort((a, b) => b.addedAt - a.addedAt);
        publish({ loaded: true, error: null, tracks: all.map(register), bytes: all.reduce((n, s) => n + s.size, 0) });
      })
      .catch(() => {
        loading = null;
        publish({ loaded: true, error: "Browser ini tidak mengizinkan penyimpanan file. Coba di luar mode Pribadi." });
      });
  }
  return loading;
}

function fromFileName(name: string): { title: string; artist: string } {
  const clean = name.replace(/\.[^.]+$/, "").replace(/_/g, " ").replace(/^\d{1,3}[.\s-]+(?=\D)/, "").trim();
  const [artist, ...rest] = clean.split(/\s+[-–]\s+/);
  return rest.length ? { artist: artist.trim(), title: rest.join(" - ").trim() } : { title: clean || name, artist: "" };
}

/** Opens the file in a silent player: gives its length, or tells that this browser can't play it. */
function probe(file: Blob): Promise<{ ok: boolean; duration?: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const el = document.createElement("audio");
    const done = (r: { ok: boolean; duration?: number }) => {
      clearTimeout(timer);
      el.removeAttribute("src");
      URL.revokeObjectURL(url);
      resolve(r);
    };
    const timer = setTimeout(() => done({ ok: true }), 4000); // slow phone: keep the file, length unknown
    el.preload = "metadata";
    el.onloadedmetadata = () => done({ ok: true, duration: Number.isFinite(el.duration) ? Math.round(el.duration) : undefined });
    el.onerror = () => done({ ok: false });
    el.src = url;
  });
}

async function shrinkCover(cover: Blob): Promise<Blob | undefined> {
  try {
    const bmp = await createImageBitmap(cover);
    const side = Math.min(bmp.width, bmp.height);
    const size = Math.min(512, side);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    canvas.getContext("2d")!.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, size, size);
    bmp.close();
    return (await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85))) || undefined;
  } catch {
    return undefined; // not a readable image
  }
}

export interface ImportResult {
  added: number;
  duplicates: number;
  unsupported: string[];
  full: boolean;
}

export async function addLocalFiles(list: File[], onProgress: (done: number, total: number) => void): Promise<ImportResult> {
  const result: ImportResult = { added: 0, duplicates: 0, unsupported: [], full: false };
  await loadLocalMusic();
  // Ask the browser not to clear the files by itself when space runs low.
  navigator.storage?.persist?.().catch(() => {});
  let done = 0;
  for (const file of list) {
    onProgress(done++, list.length);
    if ([...files.values()].some((f) => f.name === file.name && f.size === file.size)) {
      result.duplicates++;
      continue;
    }
    try {
      const [info, tags] = await Promise.all([probe(file), readTags(file)]);
      if (!info.ok) {
        result.unsupported.push(file.name);
        continue;
      }
      const guess = fromFileName(file.name);
      const stored: StoredTrack = {
        id: PREFIX + crypto.randomUUID(),
        title: tags.title || guess.title,
        artist: tags.artist || guess.artist || UNKNOWN_ARTIST,
        album: tags.album,
        durationSec: info.duration,
        addedAt: Date.now(),
        fileName: file.name,
        size: file.size,
        // Copy the content: the picked file itself can disappear once the picker closes.
        audio: new Blob([await file.arrayBuffer()], { type: file.type || "audio/mpeg" }),
        cover: tags.cover && (await shrinkCover(tags.cover)),
      };
      await run("readwrite", (s) => s.put(stored));
      publish({ tracks: [register(stored), ...snapshot.tracks], bytes: snapshot.bytes + stored.size });
      result.added++;
    } catch (err) {
      if (err instanceof DOMException && err.name === "QuotaExceededError") {
        result.full = true;
        break;
      }
      result.unsupported.push(file.name);
    }
  }
  return result;
}

export async function removeLocalTrack(id: string): Promise<void> {
  await run("readwrite", (s) => s.delete(id));
  const url = audioUrls.get(id);
  if (url) URL.revokeObjectURL(url);
  const track = snapshot.tracks.find((t) => t.id === id);
  if (track?.thumbnail.startsWith("blob:")) URL.revokeObjectURL(track.thumbnail);
  const size = files.get(id)?.size || 0;
  audioUrls.delete(id);
  files.delete(id);
  publish({ tracks: snapshot.tracks.filter((t) => t.id !== id), bytes: snapshot.bytes - size });
}

export function localAudioUrl(id: string): string | undefined {
  return audioUrls.get(id);
}

/** Reads the file again: iOS sometimes drops an address after the app has slept for long. */
export async function refreshLocalAudioUrl(id: string): Promise<string | undefined> {
  const stored = await run("readonly", (s) => s.get(id) as IDBRequest<StoredTrack | undefined>).catch(() => undefined);
  if (!stored) return undefined;
  const old = audioUrls.get(id);
  const url = URL.createObjectURL(stored.audio);
  audioUrls.set(id, url);
  if (old) URL.revokeObjectURL(old);
  return url;
}

/** Saved lists keep a cover address from an earlier visit; swap in the current one. */
export function withLocalCovers(list: Track[], own: Track[]): Track[] {
  if (!list.some((t) => isLocal(t.id))) return list;
  return list.map((t) => (isLocal(t.id) ? own.find((o) => o.id === t.id) || { ...t, thumbnail: "/icon-192.png" } : t));
}

/** Radio for own files: the listener's other songs, in random order. */
export function otherLocalTracks(id: string): Track[] {
  const rest = snapshot.tracks.filter((t) => t.id !== id);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return rest;
}

export function useLocalMusic(): Snapshot {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => snapshot,
    () => EMPTY
  );
}
