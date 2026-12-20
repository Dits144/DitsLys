"use client";

import React from "react";
import { ListMusic, Maximize2, MicVocal, PanelRight, PictureInPicture2 } from "lucide-react";
import { usePip } from "./FloatingPlayer";
import { usePlayer } from "@/context/PlayerContext";
import { useRouter } from "@/lib/router";
import { useAppUI } from "../AppUI";
import { Artwork } from "../ui/Artwork";
import {
  LikeButton,
  NextButton,
  PlayPauseButton,
  PrevButton,
  RepeatButton,
  SeekBar,
  ShuffleButton,
  VolumeControl,
} from "./PlayerParts";

/** Persistent desktop/tablet player. Lives outside the routed content so it never remounts. */
export function PlayerBar() {
  const { currentTrack, playbackNotice, setNowPlayingOpen } = usePlayer();
  const { panel, togglePanel } = useAppUI();
  const { navigate } = useRouter();
  const pip = usePip();

  return (
    <footer className="playerbar" aria-label="Pemutar musik">
      <div className="playerbar__track">
        {currentTrack ? (
          <>
            <button
              onClick={() => togglePanel("nowplaying")}
              aria-label="Tampilkan panel sedang diputar"
              style={{ borderRadius: "var(--r-sm)", flexShrink: 0 }}
            >
              <Artwork src={currentTrack.thumbnail} className="playerbar__art" size={56} />
            </button>
            <div className="playerbar__meta">
              <button className="playerbar__title" onClick={() => setNowPlayingOpen(true)} title={currentTrack.title}>
                {currentTrack.title}
              </button>
              <div aria-live="polite">
                {playbackNotice ? (
                  <span className="playerbar__artist is-notice">{playbackNotice}</span>
                ) : (
                  <button
                    className="playerbar__artist"
                    disabled={!currentTrack.artistId}
                    onClick={() => currentTrack.artistId && navigate({ name: "browse", id: currentTrack.artistId })}
                  >
                    {currentTrack.artist}
                  </button>
                )}
              </div>
            </div>
            <LikeButton />
          </>
        ) : (
          <p style={{ color: "var(--text-2)", fontSize: "var(--fs-13)" }}>Pilih lagu untuk mulai mendengarkan</p>
        )}
      </div>

      <div className="playerbar__center">
        <div className="transport">
          <span className="hide-md">
            <ShuffleButton />
          </span>
          <PrevButton />
          <PlayPauseButton size={18} />
          <NextButton />
          <span className="hide-md">
            <RepeatButton />
          </span>
        </div>
        <SeekBar />
      </div>

      <div className="playerbar__end">
        <button
          className={`icon-btn icon-dot hide-md ${panel === "lyrics" ? "is-on" : ""}`}
          onClick={() => togglePanel("lyrics")}
          aria-pressed={panel === "lyrics"}
          aria-label="Lirik"
          title="Lirik"
          disabled={!currentTrack}
        >
          <MicVocal size={18} />
        </button>
        <button
          className={`icon-btn icon-dot ${panel === "queue" ? "is-on" : ""}`}
          onClick={() => togglePanel("queue")}
          aria-pressed={panel === "queue"}
          aria-label="Antrean"
          title="Antrean"
        >
          <ListMusic size={18} />
        </button>
        <button
          className={`icon-btn icon-dot hide-md ${panel === "nowplaying" ? "is-on" : ""}`}
          onClick={() => togglePanel("nowplaying")}
          aria-pressed={panel === "nowplaying"}
          aria-label="Panel sedang diputar"
          title="Panel sedang diputar"
          disabled={!currentTrack}
        >
          <PanelRight size={18} />
        </button>
        <VolumeControl />
        {pip.mode !== "none" && (
          <button
            className={`icon-btn icon-dot ${pip.active ? "is-on" : ""}`}
            onClick={() => (pip.active ? pip.close() : pip.open())}
            aria-pressed={pip.active}
            disabled={!currentTrack}
            aria-label="Pemutar mengambang"
            title="Pemutar mengambang"
          >
            <PictureInPicture2 size={18} />
          </button>
        )}
        <button
          className="icon-btn"
          onClick={() => setNowPlayingOpen(true)}
          disabled={!currentTrack}
          aria-label="Layar penuh"
          title="Layar penuh (F)"
        >
          <Maximize2 size={18} />
        </button>
      </div>
    </footer>
  );
}
