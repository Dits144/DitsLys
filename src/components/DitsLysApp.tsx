"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { usePlayer } from "@/context/PlayerContext";
import { useArtworkColor } from "@/lib/color";
import { RouterProvider, useRouter } from "@/lib/router";
import type { Track } from "@/types/music";
import { AppUIProvider, useAppUI } from "./AppUI";
import { MiniPlayer } from "./MiniPlayer";
import { Sidebar } from "./layout/Sidebar";
import { TopBar } from "./layout/TopBar";
import { MobileNav, MobileTop } from "./layout/MobileNav";
import { RightPanel } from "./layout/RightPanel";
import { PageMetaProvider, usePageMetaValue } from "./layout/PageMeta";
import { PlayerBar } from "./player/PlayerBar";
import { ContextMenu } from "./music/ContextMenu";
import { Dialog } from "./ui/Dialog";
import { HomeView } from "./views/HomeView";
import { SearchView } from "./views/SearchView";
import { LibraryView } from "./views/LibraryView";
import { BrowseView } from "./views/BrowseView";
import { MyMusicView } from "./views/MyMusicView";
import { LikedView, PlaylistView, RecentView } from "./views/LocalViews";
import { SHORTCUTS } from "./views/ProfileView";
import { PwaProvider } from "./pwa/PwaProvider";
import { InstallGuide, NetworkStatus, UpdatePrompt } from "./pwa/PwaUI";
import { DynamicIsland } from "./player/DynamicIsland";
import { PipProvider } from "./player/FloatingPlayer";
import { KaraokeMode } from "./player/KaraokeMode";

// Code-split: these aren't needed for the first paint.
const FullscreenPlayer = dynamic(() => import("./NowPlayingModal").then((m) => m.FullscreenPlayer), { ssr: false });
const ProfileView = dynamic(() => import("./views/ProfileView").then((m) => m.ProfileView), { ssr: false });
const DownloadView = dynamic(() => import("./views/DownloadView").then((m) => m.DownloadView), { ssr: false });
const ChartsView = dynamic(() => import("./views/ChartsView").then((m) => m.ChartsView), { ssr: false });

export function DitsLysApp() {
  const { isPlaying, wantsPlay } = usePlayer();
  const playingRef = useRef(isPlaying);
  playingRef.current = isPlaying;
  // Phones pause the song just before the app counts as hidden, so "not playing" is not enough:
  // reloading for an update at that moment would end the song for good.
  const isBusy = useCallback(() => playingRef.current || wantsPlay(), [wantsPlay]);
  return (
    <PwaProvider isBusy={isBusy}>
      <RouterProvider>
        <AppUIProvider>
          <PageMetaProvider>
            <PipProvider>
              <Shell />
            </PipProvider>
          </PageMetaProvider>
        </AppUIProvider>
      </RouterProvider>
    </PwaProvider>
  );
}

function Routes({ onShortcuts }: { onShortcuts: () => void }) {
  const { view, ready } = useRouter();
  if (!ready) return null;
  switch (view.name) {
    case "home":
      return <HomeView />;
    case "search":
      return <SearchView />;
    case "library":
      return <LibraryView />;
    case "liked":
      return <LikedView />;
    case "recent":
      return <RecentView />;
    case "mymusic":
      return <MyMusicView />;
    case "charts":
      return <ChartsView />;
    case "profile":
      return <ProfileView onShortcuts={onShortcuts} />;
    case "download":
      return <DownloadView />;
    case "browse":
      return <BrowseView key={view.id} id={view.id} />;
    case "playlist":
      return <PlaylistView key={view.id} id={view.id} />;
  }
}

/** iPhone: shown on coming back when the song stayed silent, so the reason can be passed on. */
function BackgroundReport() {
  const { bgReport, closeBgReport } = usePlayer();
  if (!bgReport) return null;
  return (
    <div className="bg-report" role="dialog" aria-label="Hasil tes latar belakang">
      <strong>Lagu berhenti saat kamu keluar</strong>
      <pre tabIndex={0}>{bgReport}</pre>
      <button className="btn btn--primary btn--sm" autoFocus onClick={closeBgReport}>
        Tutup
      </button>
    </div>
  );
}

function Toasts() {
  const { islandToast, nowPlayingOpen } = usePlayer();
  const { isMobile, prefs } = useAppUI();
  // On phones the Dynamic Island shows confirmations instead.
  if (isMobile && prefs.island && !nowPlayingOpen) return null;
  return (
    <div className="toasts" role="status" aria-live="polite">
      {islandToast && (
        <div className="toast" key={islandToast}>
          {islandToast}
        </div>
      )}
    </div>
  );
}

function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog
      title="Pintasan keyboard"
      onClose={onClose}
      actions={
        <button className="btn btn--primary" onClick={onClose} data-autofocus>
          Tutup
        </button>
      }
    >
      <dl style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "8px 16px", margin: 0 }}>
        {SHORTCUTS.map(([k, v]) => (
          <React.Fragment key={k}>
            <dt>
              <span className="kbd" style={{ color: "var(--text)" }}>
                {k}
              </span>
            </dt>
            <dd style={{ margin: 0, color: "var(--text-2)" }}>{v}</dd>
          </React.Fragment>
        ))}
      </dl>
    </Dialog>
  );
}

function isTypingTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  return el.isContentEditable || el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT";
}

function useKeyboardShortcuts(openShortcuts: () => void) {
  const player = usePlayer();
  const { focusSearch } = useAppUI();
  const { navigate } = useRouter();
  const ref = useRef({ player, focusSearch, navigate, openShortcuts });
  ref.current = { player, focusSearch, navigate, openShortcuts };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const { player: p, focusSearch: fs, navigate: nav, openShortcuts: os } = ref.current;
      if (e.defaultPrevented) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (!fs()) {
          nav({ name: "search" });
          setTimeout(fs, 50);
        }
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target)) return;
      // Don't steal keys while a confirm dialog, prompt or menu is open.
      if (document.querySelector(".overlay, .menu")) return;

      const target = e.target as HTMLElement | null;
      // Space activates focused buttons; arrows belong to sliders, tabs, menus and lists.
      const onControl = Boolean(target?.closest("button, a, [role='slider'], [role='tab'], summary"));
      const ownsArrows = Boolean(target?.closest("[role='slider'], [role='tablist'], [role='menu'], [role='listbox']"));

      switch (e.key) {
        case " ":
        case "k":
          if (e.key === " " && onControl) return;
          e.preventDefault();
          p.togglePlay();
          break;
        case "ArrowRight":
          if (ownsArrows) return;
          e.preventDefault();
          if (e.shiftKey) p.nextTrack();
          else p.seekBy(5);
          break;
        case "ArrowLeft":
          if (ownsArrows) return;
          e.preventDefault();
          if (e.shiftKey) p.prevTrack();
          else p.seekBy(-5);
          break;
        case "ArrowUp":
          if (!e.shiftKey) return;
          e.preventDefault();
          p.setVolume((p.muted ? 0 : p.volume) + 10);
          break;
        case "ArrowDown":
          if (!e.shiftKey) return;
          e.preventDefault();
          p.setVolume((p.muted ? 0 : p.volume) - 10);
          break;
        case "m":
        case "M":
          p.toggleMute();
          break;
        case "l":
        case "L":
          if (p.currentTrack) p.toggleFavorite(p.currentTrack);
          break;
        case "s":
        case "S":
          p.toggleShuffle();
          p.showIslandToast(p.shuffle ? "Acak mati" : "Acak aktif");
          break;
        case "r":
        case "R":
          p.cycleRepeat();
          p.showIslandToast(p.repeat === "off" ? "Ulangi semua" : p.repeat === "all" ? "Ulangi satu lagu" : "Ulangi mati");
          break;
        case "f":
        case "F":
          if (p.currentTrack) p.setNowPlayingOpen(!p.nowPlayingOpen);
          break;
        case "/":
          e.preventDefault();
          if (!fs()) {
            nav({ name: "search" });
            setTimeout(fs, 50);
          }
          break;
        case "?":
          os();
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

/** ?song=<videoId> share links: resolve and start playing once, then clean the URL. */
function useSongDeepLink() {
  const { playTrack } = usePlayer();
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    const params = new URLSearchParams(window.location.search);
    const songId = params.get("song");
    if (!songId) return;
    params.delete("song");
    const qs = params.toString();
    window.history.replaceState(window.history.state, "", qs ? `/?${qs}` : "/");
    fetch(`/api/resolve?url=${encodeURIComponent(`https://music.youtube.com/watch?v=${songId}`)}`)
      .then((r) => r.json())
      .then((d: { kind?: string; track?: Track }) => {
        if (d.kind === "track" && d.track) playTrack(d.track);
      })
      .catch(() => {});
  }, [playTrack]);
}

function Shell() {
  const { view, scrollRef } = useRouter();
  const { prefs, panel, isMobile } = useAppUI();
  const { art } = usePageMetaValue();
  const tint = useArtworkColor(art);
  const [scrolled, setScrolled] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const openShortcuts = useCallback(() => setShortcutsOpen(true), []);

  useKeyboardShortcuts(openShortcuts);
  useSongDeepLink();

  const scrollEl = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    scrollRef.current = scrollEl.current;
  }, [scrollRef]);

  useEffect(() => {
    const el = scrollEl.current;
    if (!el) return;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setScrolled(el.scrollTop > 48));
    };
    onScroll();
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener("scroll", onScroll);
    };
  }, [view]);

  return (
    <>
      <a className="skip-link" href="#content">
        Langsung ke konten
      </a>
      <div className="app" data-collapsed={prefs.sidebarCollapsed} data-panel={Boolean(panel)}>
        <Sidebar />

        <main className="main panel" style={{ ["--art-tint" as string]: tint } as React.CSSProperties}>
          <div className="main__scroll" ref={scrollEl}>
            <div className="main__tint" aria-hidden />
            {!isMobile && <TopBar scrolled={scrolled} onShortcuts={openShortcuts} />}
            <MobileTop scrolled={scrolled} />
            <div className="main__content" id="content" tabIndex={-1}>
              <NetworkStatus />
              <Routes onShortcuts={openShortcuts} />
            </div>
          </div>
        </main>

        {!isMobile && <RightPanel />}
        {!isMobile && <PlayerBar />}
      </div>

      <MiniPlayer />
      <MobileNav />
      <DynamicIsland />
      <FullscreenPlayer />
      <KaraokeMode />
      <ContextMenu />
      <Toasts />
      <BackgroundReport />
      <UpdatePrompt />
      <InstallGuide />
      {shortcutsOpen && <ShortcutsDialog onClose={() => setShortcutsOpen(false)} />}
    </>
  );
}
