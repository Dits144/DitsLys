import { useEffect, useState } from "react";

/**
 * Small client fetch layer:
 * - in-memory cache with TTL (stale data is served instantly, then refreshed)
 * - de-duplicates identical in-flight requests
 * - callers can abort; a shared request is only aborted when every caller left
 */

type Entry = { at: number; data: unknown };

const cache = new Map<string, Entry>();
const inflight = new Map<string, { promise: Promise<unknown>; controller: AbortController; users: number }>();

const MAX_ENTRIES = 120;

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/** Tell the app whether the network looked reachable (navigator.onLine alone is unreliable). */
export function reportNetwork(ok: boolean) {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("ditslys:net", { detail: { ok } }));
}

/** Fired by the PWA layer when the network comes back (from any signal). */
export const ONLINE_EVENT = "ditslys:online";

export function peek<T>(url: string, ttlMs: number): T | undefined {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < ttlMs) return hit.data as T;
  return undefined;
}

export function getJSON<T>(url: string, opts: { ttlMs?: number; signal?: AbortSignal } = {}): Promise<T> {
  const ttl = opts.ttlMs ?? 5 * 60_000;
  const fresh = peek<T>(url, ttl);
  if (fresh !== undefined) return Promise.resolve(fresh);

  let entry = inflight.get(url);
  if (!entry) {
    const controller = new AbortController();
    const promise = fetch(url, { signal: controller.signal })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        // 503 from our service worker = offline with nothing cached.
        // X-DitsLys-Offline = a cached copy served by the worker because the network failed.
        const offlineCopy = res.headers.get("X-DitsLys-Offline") === "1";
        const offlineEmpty =
          res.status === 503 && (body as { error?: string }).error === "Kamu sedang offline";
        reportNetwork(!offlineCopy && !offlineEmpty);
        if (!res.ok) {
          throw new ApiError((body as { error?: string }).error || `Request failed (${res.status})`, res.status);
        }
        cache.set(url, { at: Date.now(), data: body });
        if (cache.size > MAX_ENTRIES) {
          const oldest = cache.keys().next().value;
          if (oldest) cache.delete(oldest);
        }
        return body;
      })
      .catch((err) => {
        if (err instanceof TypeError) reportNetwork(false); // fetch() network failure
        throw err;
      })
      .finally(() => {
        if (inflight.get(url) === entry) inflight.delete(url);
      });
    entry = { promise, controller, users: 0 };
    inflight.set(url, entry);
  }

  const shared = entry;
  shared.users += 1;
  const signal = opts.signal;

  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const onAbort = () => {
      if (settled) return;
      settled = true;
      shared.users -= 1;
      if (shared.users <= 0) {
        // Drop it first so a caller arriving later starts a fresh request
        // instead of joining one that is being cancelled.
        if (inflight.get(url) === shared) inflight.delete(url);
        shared.controller.abort();
      }
      reject(new DOMException("Aborted", "AbortError"));
    };
    if (signal) {
      if (signal.aborted) return onAbort();
      signal.addEventListener("abort", onAbort, { once: true });
    }
    shared.promise.then(
      (d) => {
        if (settled) return;
        settled = true;
        signal?.removeEventListener("abort", onAbort);
        resolve(d as T);
      },
      (e) => {
        if (settled) return;
        settled = true;
        signal?.removeEventListener("abort", onAbort);
        reject(e);
      }
    );
  });
}

export function isAbort(err: unknown): boolean {
  return err instanceof DOMException && err.name === "AbortError";
}

export type Resource<T> = {
  data: T | undefined;
  error: string | null;
  loading: boolean;
  reload: () => void;
};

/** Fetch JSON for a URL (null = skip). Aborts on change/unmount, serves cached data first. */
export function useResource<T>(url: string | null, ttlMs = 5 * 60_000): Resource<T> {
  const [state, setState] = useState<{ url: string | null; data: T | undefined; error: string | null; loading: boolean }>(
    () => ({ url, data: url ? peek<T>(url, ttlMs) : undefined, error: null, loading: Boolean(url) })
  );
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!url) {
      setState({ url, data: undefined, error: null, loading: false });
      return;
    }
    const cached = peek<T>(url, ttlMs);
    if (cached !== undefined && nonce === 0) {
      setState({ url, data: cached, error: null, loading: false });
      return;
    }
    const ctrl = new AbortController();
    setState((s) => ({ url, data: s.url === url ? s.data : undefined, error: null, loading: true }));
    if (nonce > 0) cache.delete(url);
    getJSON<T>(url, { ttlMs, signal: ctrl.signal })
      .then((data) => setState({ url, data, error: null, loading: false }))
      .catch((err) => {
        if (isAbort(err)) return;
        setState({ url, data: undefined, error: err instanceof Error ? err.message : "Gagal memuat", loading: false });
      });
    return () => ctrl.abort();
  }, [url, ttlMs, nonce]);

  // Network came back: retry anything that failed while offline.
  const failed = Boolean(state.error);
  useEffect(() => {
    if (!failed || !url) return;
    const onOnline = () => setNonce((n) => n + 1);
    window.addEventListener("online", onOnline);
    window.addEventListener(ONLINE_EVENT, onOnline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener(ONLINE_EVENT, onOnline);
    };
  }, [failed, url]);

  const stale = state.url !== url;
  return {
    data: stale ? (url ? peek<T>(url, ttlMs) : undefined) : state.data,
    error: stale ? null : state.error,
    loading: stale ? Boolean(url) : state.loading,
    reload: () => setNonce((n) => n + 1),
  };
}
