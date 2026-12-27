"use client";

import React, { useEffect, useRef, useState } from "react";
import { ChevronDown, ListMusic, MicVocal, MoreHorizontal, PictureInPicture2, Radio, SlidersHorizontal, X } from "lucide-react";
import { usePip } from "./player/FloatingPlayer";
import { isLocal } from "@/lib/localMusic";
import { usePlayer } from "@/context/PlayerContext";
import { useResource } from "@/lib/api";
import { useArtworkColor } from "@/lib/color";
import { useRouter } from "@/lib/router";
import type { Shelf } from "@/types/music";
import { useAppUI, useMediaQuery } from "./AppUI";
import { useFocusTrap } from "./ui/Dialog";
import { Artwork } from "./ui/Artwork";
import { ErrorState, RailSkeleton } from "./ui/States";
import { ShelfSection } from "./music/MusicSection";
import { CurrentLyricLine, LyricsView } from "./player/LyricsView";
import { QueueView } from "./player/QueueView";
import { PlaybackSettings } from "./player/PlaybackSettings";
import { LikeButton, NextButton, PlayPauseButton, PrevButton, RepeatButton, SeekBar, ShuffleButton } from "./player/PlayerParts";

type SideTab = "lyrics" | "queue" | "related" | "settings";

const TABS: { id: SideTab; label: string; Icon: typeof MicVocal }[] = [
  { id: "lyrics", label: "Lirik", Icon: MicVocal },
  { id: "queue", label: "Antrean", Icon: ListMusic },
  { id: "related", label: "Terkait", Icon: Radio },
  { id: "settings", label: "Pengaturan", Icon: SlidersHorizontal },
];

function RelatedView({ videoId }: { videoId: string }) {
  const res = useResource<{ shelves: Shelf[] }>(isLocal(videoId) ? null : `/api/related?videoId=${encodeURIComponent(videoId)}`, 10 * 60_000);
  if (res.loading && !res.data) return <RailSkeleton count={4} />;
  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />;
  const shelves = res.data?.shelves || [];
  if (!shelves.length) return <p className="state">Belum ada rekomendasi terkait untuk lagu ini.</p>;
  return (
    <div style={{ paddingTop: 8 }}>
      {shelves.map((s, i) => (
        <ShelfSection key={i} shelf={s} />
      ))}
    </div>
  );
}

function SideContent({ tab, scrollRef }: { tab: SideTab; scrollRef: React.RefObject<HTMLElement | null> }) {
  const { currentTrack } = usePlayer();
  if (!currentTrack) return null;
  if (tab === "lyrics") return <LyricsView scrollRef={scrollRef} />;
  if (tab === "queue") return <QueueView />;
  if (tab === "related") return <RelatedView videoId={currentTrack.id} />;
  return <PlaybackSettings />;
}

/** Fullscreen player (mobile and desktop). Swipe down to close, swipe the artwork to skip. */
export function FullscreenPlayer() {
  const { currentTrack, isPlaying, nowPlayingOpen, nowPlayingTab, setNowPlayingOpen, nextTrack, prevTrack } = usePlayer();
  if (!nowPlayingOpen || !currentTrack) return null;
  return (
    <FullscreenInner
      key="fs"
      initialTab={nowPlayingTab === "song" ? null : (nowPlayingTab as SideTab)}
      onClose={() => setNowPlayingOpen(false)}
      isPlaying={isPlaying}
      onNext={nextTrack}
      onPrev={prevTrack}
    />
  );
}

function FullscreenInner({
  initialTab,
  onClose,
  isPlaying,
  onNext,
  onPrev,
}: {
  initialTab: SideTab | null;
  onClose: () => void;
  isPlaying: boolean;
  onNext: () => void;
  onPrev: () => void;
}) {
  const { currentTrack, lyrics, plainLyrics, setNowPlayingTab } = usePlayer();
  const { openMenu, setKaraokeOpen } = useAppUI();
  const { navigate } = useRouter();
  const pip = usePip();
  const wide = useMediaQuery("(min-width: 1024px)");
  const hasLyrics = lyrics.length > 0 || Boolean(plainLyrics);
  const [tab, setTab] = useState<SideTab | null>(initialTab);
  const ref = useRef<HTMLDivElement | null>(null);
  const sideScroll = useRef<HTMLDivElement | null>(null);
  const sheetScroll = useRef<HTMLDivElement | null>(null);
  const tint = useArtworkColor(currentTrack?.thumbnail);
  const gesture = useRef<{ x: number; y: number; onArt: boolean } | null>(null);

  // Desktop always shows a side column; default to lyrics when there are any.
  const sideTab: SideTab = tab ?? (hasLyrics ? "lyrics" : "queue");

  const close = () => {
    if (!wide && tab) {
      setTab(null);
      return;
    }
    setNowPlayingTab("song");
    onClose();
  };

  useFocusTrap(ref, close);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  if (!currentTrack) return null;

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType !== "touch") return;
    const onArt = (e.target as HTMLElement).closest(".fs__art-wrap") !== null;
    gesture.current = { x: e.clientX, y: e.clientY, onArt };
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    if (dy > 110 && Math.abs(dx) < 70) close();
    else if (g.onArt && Math.abs(dx) > 70 && Math.abs(dy) < 50) (dx < 0 ? onNext : onPrev)();
  };

  return (
    <div
      ref={ref}
      className="fs"
      role="dialog"
      aria-modal="true"
      aria-label={`Sedang diputar: ${currentTrack.title}`}
      style={{ ["--fs-tint" as string]: tint } as React.CSSProperties}
    >
      <div className="fs__top">
        <button className="icon-btn" onClick={() => { setNowPlayingTab("song"); onClose(); }} aria-label="Tutup pemutar" data-autofocus>
          <ChevronDown size={24} />
        </button>
        <div className="fs__top-title">
          <div className="fs__top-kind">Sedang diputar</div>
          <div className="fs__top-name">{currentTrack.album || currentTrack.artist}</div>
        </div>
        {lyrics.length > 0 && (
          <button className="icon-btn" onClick={() => setKaraokeOpen(true)} aria-label="Mode karaoke" title="Mode karaoke">
            <MicVocal size={22} />
          </button>
        )}
        {pip.mode !== "none" && (
          <button
            className={`icon-btn ${pip.active ? "is-on" : ""}`}
            onClick={() => {
              if (pip.active) {
                pip.close();
                return;
              }
              pip.open();
              // On phones, step out of the fullscreen view so the floating window takes over.
              if (!wide) {
                setNowPlayingTab("song");
                onClose();
              }
            }}
            aria-pressed={pip.active}
            aria-label="Widget mengambang"
            title="Widget mengambang"
          >
            <PictureInPicture2 size={22} />
          </button>
        )}
        <button
          className="icon-btn"
          onClick={(e) => openMenu({ kind: "track", track: currentTrack }, wide ? e.currentTarget : null)}
          aria-label="Pilihan lain"
          aria-haspopup="menu"
        >
          <MoreHorizontal size={22} />
        </button>
      </div>

      <div className={`fs__body ${wide ? "has-side" : ""}`}>
        <div className="fs__stage" onPointerDown={onPointerDown} onPointerUp={onPointerUp}>
          <div className="fs__art-wrap">
            <Artwork
              src={currentTrack.thumbnail}
              alt={`Sampul ${currentTrack.title}`}
              className={`fs__art ${isPlaying ? "" : "is-paused"}`}
              eager
              iconSize={64}
            />
          </div>

          <div>
            <div className="fs__meta">
              <div className="fs__meta-text">
                <h2 className="fs__title" title={currentTrack.title}>
                  {currentTrack.title}
                </h2>
                <button
                  className="fs__artist"
                  disabled={!currentTrack.artistId}
                  onClick={() => {
                    if (!currentTrack.artistId) return;
                    setNowPlayingTab("song");
                    onClose();
                    navigate({ name: "browse", id: currentTrack.artistId });
                  }}
                >
                  {currentTrack.artist}
                </button>
              </div>
              <LikeButton size={24} />
            </div>
            {!wide && (
              <div style={{ marginTop: 8 }}>
                <CurrentLyricLine onOpen={() => setTab("lyrics")} />
              </div>
            )}
          </div>

          <SeekBar large />

          <div className="fs__controls">
            <ShuffleButton size={22} />
            <PrevButton size={28} />
            <PlayPauseButton size={28} />
            <NextButton size={28} />
            <RepeatButton size={22} />
          </div>

          {wide && <div style={{ height: 24 }} />}
        </div>

        {wide && (
          <div className="fs__side">
            <div className="chip-row" role="tablist" aria-label="Panel pemutar" style={{ padding: "8px 0 16px" }}>
              {TABS.map(({ id, label }) => (
                <button
                  key={id}
                  role="tab"
                  className="chip"
                  aria-selected={sideTab === id}
                  onClick={() => setTab(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="fs__side-body" ref={sideScroll} role="tabpanel">
              <SideContent tab={sideTab} scrollRef={sideScroll} />
            </div>
          </div>
        )}
      </div>

      {!wide && (
        <div className="fs__foot">
          {TABS.map(({ id, label, Icon }) => (
            <button
              key={id}
              className={`icon-btn ${tab === id ? "is-on" : ""}`}
              onClick={() => setTab(tab === id ? null : id)}
              aria-pressed={tab === id}
              aria-label={label}
              style={{ width: 48, height: 48 }}
            >
              <Icon size={22} />
            </button>
          ))}
        </div>
      )}

      {!wide && tab && (
        <div className="fs__sheet" role="region" aria-label={TABS.find((t) => t.id === tab)?.label}>
          <div className="rpanel__head" style={{ padding: "8px 8px 8px 16px" }}>
            <h3 className="rpanel__title">{TABS.find((t) => t.id === tab)?.label}</h3>
            <button className="icon-btn" onClick={() => setTab(null)} aria-label="Tutup panel">
              <X size={22} />
            </button>
          </div>
          <div className="fs__sheet-body" ref={sheetScroll}>
            <SideContent tab={tab} scrollRef={sheetScroll} />
          </div>
        </div>
      )}
    </div>
  );
}

/** Kept for backwards compatibility with the old import name. */
export const NowPlayingModal = FullscreenPlayer;
