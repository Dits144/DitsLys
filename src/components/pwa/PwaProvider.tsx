"use client";

import { ONLINE_EVENT } from "@/lib/api";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

/* ------------------------------------------------------------------ *
 * PWA state: service worker + updates, install prompt, platform,
 * standalone mode and network status.
 * ------------------------------------------------------------------ */

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export type Platform = {
  os: "ios" | "android" | "other";
  /** iOS: which browser. Only Safari (and iOS 16.4+ Chrome/Edge via Share) can add to Home Screen. */
  browser: "safari" | "chrome" | "firefox" | "edge" | "samsung" | "other";
};

interface PwaValue {
  platform: Platform;
  isStandalone: boolean;
  online: boolean;
  canPromptInstall: boolean;
  promptInstall: () => Promise<"accepted" | "dismissed" | "unavailable">;
  installed: boolean;
  updateReady: boolean;
  applyUpdate: () => void;
  guideOpen: boolean;
  setGuideOpen: (open: boolean) => void;
  guideTab: GuideTab | null;
  openGuide: (tab?: GuideTab) => void;
  swActive: boolean;
}

export type GuideTab = "ios" | "android" | "desktop";

const PwaContext = createContext<PwaValue | null>(null);

function detectPlatform(): Platform {
  if (typeof navigator === "undefined") return { os: "other", browser: "other" };
  const ua = navigator.userAgent;
  const iPadOS = ua.includes("Macintosh") && navigator.maxTouchPoints > 1;
  const ios = /iPhone|iPad|iPod/.test(ua) || iPadOS;
  const android = /Android/.test(ua);
  let browser: Platform["browser"] = "other";
  if (ios) {
    if (/CriOS/.test(ua)) browser = "chrome";
    else if (/FxiOS/.test(ua)) browser = "firefox";
    else if (/EdgiOS/.test(ua)) browser = "edge";
    else if (/Safari/.test(ua)) browser = "safari";
  } else if (/SamsungBrowser/.test(ua)) browser = "samsung";
  else if (/Edg\//.test(ua)) browser = "edge";
  else if (/Firefox/.test(ua)) browser = "firefox";
  else if (/Chrome/.test(ua)) browser = "chrome";
  return { os: ios ? "ios" : android ? "android" : "other", browser };
}

function detectStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION || "dev";
// The worker caches aggressively; keep it out of `next dev` unless explicitly enabled.
const SW_ENABLED = process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_PWA_DEV === "1";

export function PwaProvider({
  children,
  isBusy,
}: {
  children: React.ReactNode;
  /** True while music is playing or meant to be playing: updates are never applied then without the user's tap. */
  isBusy: () => boolean;
}) {
  const [platform, setPlatform] = useState<Platform>({ os: "other", browser: "other" });
  const [isStandalone, setStandalone] = useState(false);
  const [online, setOnline] = useState(true);
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const [guideOpen, setGuideOpenState] = useState(false);
  const [guideTab, setGuideTab] = useState<GuideTab | null>(null);
  const setGuideOpen = useCallback((open: boolean) => {
    setGuideOpenState(open);
    if (!open) setGuideTab(null);
  }, []);
  const openGuide = useCallback((tab?: GuideTab) => {
    setGuideTab(tab ?? null);
    setGuideOpenState(true);
  }, []);
  const [swActive, setSwActive] = useState(false);
  const userRequestedReload = useRef(false);
  const busyRef = useRef(isBusy);
  busyRef.current = isBusy;

  useEffect(() => {
    setPlatform(detectPlatform());
    setStandalone(detectStandalone());
    setOnline(navigator.onLine);

    const mq = window.matchMedia("(display-mode: standalone)");
    const onMode = () => setStandalone(detectStandalone());
    mq.addEventListener?.("change", onMode);

    const onBip = (e: Event) => {
      e.preventDefault(); // we show our own button instead of the mini-infobar
      setInstallEvent(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setInstallEvent(null);
    };
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    const onNet = (e: Event) => setOnline(Boolean((e as CustomEvent<{ ok: boolean }>).detail?.ok));
    window.addEventListener("ditslys:net", onNet);
    window.addEventListener("beforeinstallprompt", onBip);
    window.addEventListener("appinstalled", onInstalled);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      mq.removeEventListener?.("change", onMode);
      window.removeEventListener("beforeinstallprompt", onBip);
      window.removeEventListener("appinstalled", onInstalled);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("ditslys:net", onNet);
    };
  }, []);

  // While offline, probe the server so we notice recovery even if the browser's
  // `online` event never fires (captive Wi-Fi, flaky mobile data). On recovery,
  // broadcast ONLINE_EVENT so failed data reloads and playback resumes.
  const wasOffline = useRef(false);
  useEffect(() => {
    if (online) {
      if (wasOffline.current) {
        wasOffline.current = false;
        window.dispatchEvent(new Event(ONLINE_EVENT));
      }
      return;
    }
    wasOffline.current = true;
    const probe = async () => {
      try {
        const res = await fetch(`/manifest.webmanifest?probe=${Date.now()}`, { cache: "no-store" });
        if (res.ok) setOnline(true);
      } catch {
        // still offline
      }
    };
    const iv = setInterval(probe, 4000);
    window.addEventListener("online", probe);
    return () => {
      clearInterval(iv);
      window.removeEventListener("online", probe);
    };
  }, [online]);

  // Service worker registration + update detection.
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (!SW_ENABLED) {
      // Clean up any worker left from earlier builds so `next dev` is never served stale files.
      navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister())).catch(() => {});
      return;
    }
    let reg: ServiceWorkerRegistration | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;

    const track = (r: ServiceWorkerRegistration) => {
      if (r.waiting && navigator.serviceWorker.controller) setWaiting(r.waiting);
      r.addEventListener("updatefound", () => {
        const nw = r.installing;
        if (!nw) return;
        nw.addEventListener("statechange", () => {
          // "installed" while a controller exists = an update, not the first install.
          if (nw.state === "installed" && navigator.serviceWorker.controller) setWaiting(nw);
        });
      });
    };

    const onControllerChange = () => {
      if (userRequestedReload.current) window.location.reload();
    };
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

    const register = async () => {
      try {
        reg = await navigator.serviceWorker.register(`/sw.js?v=${encodeURIComponent(APP_VERSION)}`, {
          scope: "/",
          updateViaCache: "none",
        });
        track(reg);
        const ready = await navigator.serviceWorker.ready;
        setSwActive(true);
        // Hand the worker the files this page already loaded, so the shell works offline right away.
        const urls = performance
          .getEntriesByType("resource")
          .map((e) => e.name)
          .filter((u) => u.includes("/_next/static/"));
        ready.active?.postMessage({ type: "CACHE_URLS", urls });
        // Check for a new deploy hourly and whenever the app comes back to the foreground.
        timer = setInterval(() => reg?.update().catch(() => {}), 60 * 60 * 1000);
      } catch {
        // Registration can fail in private modes; the app still works without it.
      }
    };

    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });

    const onVisible = () => {
      if (document.visibilityState === "visible") reg?.update().catch(() => {});
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      if (timer) clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
    };
  }, []);

  const applyUpdate = useCallback(() => {
    if (!waiting) return;
    userRequestedReload.current = true;
    waiting.postMessage({ type: "SKIP_WAITING" });
    // Safety net if controllerchange doesn't fire (e.g. worker already active).
    setTimeout(() => window.location.reload(), 3000);
  }, [waiting]);

  // Automatic update: apply silently when the app goes to the background with no music playing.
  // Everything (view, library, queue settings) is restored from the URL and local storage.
  useEffect(() => {
    if (!waiting) return;
    const onHide = () => {
      if (document.visibilityState === "hidden" && !busyRef.current()) applyUpdate();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [waiting, applyUpdate]);

  const promptInstall = useCallback(async () => {
    if (!installEvent) return "unavailable" as const;
    await installEvent.prompt();
    const choice = await installEvent.userChoice.catch(() => ({ outcome: "dismissed" as const }));
    setInstallEvent(null);
    return choice.outcome;
  }, [installEvent]);

  // Warm the lazily loaded screens after startup so they also open offline.
  useEffect(() => {
    const w = window as Window & { requestIdleCallback?: (cb: () => void) => number };
    const run = () => {
      import("../NowPlayingModal").catch(() => {});
      import("../views/ProfileView").catch(() => {});
      import("../views/ChartsView").catch(() => {});
    };
    const id = w.requestIdleCallback ? w.requestIdleCallback(run) : window.setTimeout(run, 2500);
    return () => {
      if (!w.requestIdleCallback) clearTimeout(id);
    };
  }, []);

  const value = useMemo<PwaValue>(
    () => ({
      platform,
      isStandalone,
      online,
      canPromptInstall: Boolean(installEvent),
      promptInstall,
      installed,
      updateReady: Boolean(waiting),
      applyUpdate,
      guideOpen,
      setGuideOpen,
      guideTab,
      openGuide,
      swActive,
    }),
    [platform, isStandalone, online, installEvent, promptInstall, installed, waiting, applyUpdate, guideOpen, setGuideOpen, guideTab, openGuide, swActive]
  );

  return <PwaContext.Provider value={value}>{children}</PwaContext.Provider>;
}

export function usePwa(): PwaValue {
  const ctx = useContext(PwaContext);
  if (!ctx) throw new Error("usePwa must be used within PwaProvider");
  return ctx;
}
