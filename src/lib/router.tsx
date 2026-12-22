"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

/**
 * In-app router. The whole app is one Next.js page so the audio iframe never
 * unmounts; views are mirrored into the URL with the History API so the
 * browser's back/forward buttons, our back/forward buttons and reloads work.
 */

export type LibraryTab = "all" | "playlists" | "artists" | "albums";

export type View =
  | { name: "home" }
  | { name: "search"; q?: string; filter?: string }
  | { name: "library"; tab?: LibraryTab }
  | { name: "liked" }
  | { name: "recent" }
  | { name: "charts" }
  | { name: "background"; genre?: string }
  | { name: "profile" }
  | { name: "download" }
  | { name: "browse"; id: string }
  | { name: "playlist"; id: string };

type HistoryState = { __ditslys: true; idx: number; view: View };

function viewToUrl(view: View): string {
  const p = new URLSearchParams();
  switch (view.name) {
    case "home":
      break;
    case "search":
      p.set("v", "search");
      if (view.q) p.set("q", view.q);
      if (view.filter) p.set("f", view.filter);
      break;
    case "library":
      p.set("v", "library");
      if (view.tab && view.tab !== "all") p.set("tab", view.tab);
      break;
    case "background":
      p.set("v", "background");
      if (view.genre) p.set("g", view.genre);
      break;
    case "browse":
    case "playlist":
      p.set("v", view.name);
      p.set("id", view.id);
      break;
    default:
      p.set("v", view.name);
  }
  const qs = p.toString();
  return qs ? `/?${qs}` : "/";
}

export function urlToView(search: string): View {
  const p = new URLSearchParams(search);
  const v = p.get("v");
  switch (v) {
    case "search":
      return { name: "search", q: p.get("q") || undefined, filter: p.get("f") || undefined };
    case "library": {
      const tab = p.get("tab") as LibraryTab | null;
      return { name: "library", tab: tab && ["playlists", "artists", "albums"].includes(tab) ? tab : "all" };
    }
    case "background":
      return { name: "background", genre: p.get("g") || undefined };
    case "liked":
    case "recent":
    case "charts":
    case "profile":
    case "download":
      return { name: v };
    case "browse":
    case "playlist": {
      const id = p.get("id");
      return id ? { name: v, id } : { name: "home" };
    }
    default:
      return { name: "home" };
  }
}

export function sameView(a: View, b: View): boolean {
  return viewToUrl(a) === viewToUrl(b);
}

interface RouterValue {
  view: View;
  navigate: (view: View, opts?: { replace?: boolean }) => void;
  back: () => void;
  forward: () => void;
  canBack: boolean;
  canForward: boolean;
  /** False until the URL has been read on the client (avoids mounting the wrong view first). */
  ready: boolean;
  /** Ref for the scrolling element so scroll is restored on back/forward. */
  scrollRef: React.MutableRefObject<HTMLElement | null>;
}

const RouterContext = createContext<RouterValue | null>(null);

export function RouterProvider({ children }: { children: React.ReactNode }) {
  const [view, setView] = useState<View>({ name: "home" });
  const [idx, setIdx] = useState(0);
  const [ready, setReady] = useState(false);
  const maxIdxRef = useRef(0);
  const scrollRef = useRef<HTMLElement | null>(null);
  const scrollPositions = useRef(new Map<number, number>());
  const idxRef = useRef(0);

  useEffect(() => {
    const initial = urlToView(window.location.search);
    const st = window.history.state as HistoryState | null;
    const startIdx = st?.__ditslys ? st.idx : 0;
    // Merge, never overwrite: Next.js keeps its own router state on each history
    // entry and does a full reload on back/forward if it's missing.
    window.history.replaceState(
      { ...(window.history.state || {}), __ditslys: true, idx: startIdx, view: initial },
      "",
      window.location.href
    );
    idxRef.current = startIdx;
    maxIdxRef.current = startIdx;
    setIdx(startIdx);
    setView(initial);
    setReady(true);

    const onPop = (e: PopStateEvent) => {
      const s = e.state as HistoryState | null;
      if (scrollRef.current) scrollPositions.current.set(idxRef.current, scrollRef.current.scrollTop);
      const next = s?.__ditslys ? s.view : urlToView(window.location.search);
      const nextIdx = s?.__ditslys ? s.idx : 0;
      idxRef.current = nextIdx;
      setIdx(nextIdx);
      setView(next);
      requestAnimationFrame(() => {
        if (scrollRef.current) scrollRef.current.scrollTop = scrollPositions.current.get(nextIdx) ?? 0;
      });
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const navigate = useCallback((next: View, opts?: { replace?: boolean }) => {
    const url = viewToUrl(next);
    if (opts?.replace) {
      window.history.replaceState(
        { ...(window.history.state || {}), __ditslys: true, idx: idxRef.current, view: next },
        "",
        url
      );
      setView(next);
      return;
    }
    if (window.location.pathname + window.location.search === url) {
      if (scrollRef.current) scrollRef.current.scrollTo({ top: 0 });
      return;
    }
    if (scrollRef.current) scrollPositions.current.set(idxRef.current, scrollRef.current.scrollTop);
    const nextIdx = idxRef.current + 1;
    window.history.pushState({ ...(window.history.state || {}), __ditslys: true, idx: nextIdx, view: next }, "", url);
    idxRef.current = nextIdx;
    maxIdxRef.current = nextIdx;
    setIdx(nextIdx);
    setView(next);
    requestAnimationFrame(() => {
      if (scrollRef.current) scrollRef.current.scrollTop = 0;
    });
  }, []);

  const back = useCallback(() => {
    if (idxRef.current > 0) window.history.back();
  }, []);
  const forward = useCallback(() => {
    if (idxRef.current < maxIdxRef.current) window.history.forward();
  }, []);

  const value = useMemo<RouterValue>(
    () => ({
      view,
      navigate,
      back,
      forward,
      canBack: idx > 0,
      canForward: idx < maxIdxRef.current,
      ready,
      scrollRef,
    }),
    [view, navigate, back, forward, idx, ready]
  );

  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>;
}

export function useRouter(): RouterValue {
  const ctx = useContext(RouterContext);
  if (!ctx) throw new Error("useRouter must be used within RouterProvider");
  return ctx;
}
