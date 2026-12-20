"use client";

import React, { useState } from "react";
import { usePlayer } from "@/context/PlayerContext";

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: () => void; label: string }) {
  return <button className="switch" role="switch" aria-checked={checked} aria-label={label} onClick={onChange} />;
}

export function Setting({
  title,
  desc,
  control,
}: {
  title: string;
  desc?: string;
  control: React.ReactNode;
}) {
  return (
    <div className="setting">
      <div className="setting__text">
        <div className="setting__title">{title}</div>
        {desc && <div className="setting__desc">{desc}</div>}
      </div>
      {control}
    </div>
  );
}

const SLEEP_OPTIONS = [15, 30, 45, 60];

/** Playback options shared by the fullscreen player and the profile page. */
export function PlaybackSettings() {
  const {
    speed,
    cycleSpeed,
    autoplay,
    toggleAutoplay,
    sponsorBlock,
    toggleSponsorBlock,
    hqMode,
    toggleHqMode,
    sleepMinutesLeft,
    setSleepTimer,
  } = usePlayer();
  const [custom, setCustom] = useState("");

  return (
    <div className="settings">
      <Setting
        title="Putar otomatis"
        desc="Lanjutkan dengan lagu serupa setelah antrean habis"
        control={<Switch checked={autoplay} onChange={toggleAutoplay} label="Putar otomatis" />}
      />
      <Setting
        title="Lewati bagian non-musik"
        desc="Pakai SponsorBlock untuk melewati intro, iklan, dan bagian tanpa musik"
        control={<Switch checked={sponsorBlock} onChange={toggleSponsorBlock} label="Lewati bagian non-musik" />}
      />
      <Setting
        title="Kualitas tertinggi"
        desc="Minta stream kualitas maksimal. Memakai lebih banyak data."
        control={<Switch checked={hqMode} onChange={toggleHqMode} label="Kualitas tertinggi" />}
      />
      <Setting
        title="Kecepatan putar"
        desc="Ketuk untuk mengganti"
        control={
          <button className="btn btn--outline btn--sm tnum" onClick={cycleSpeed} aria-label={`Kecepatan putar ${speed}x. Ganti`}>
            {String(speed).replace(".", ",")}×
          </button>
        }
      />
      <div className="setting" style={{ flexWrap: "wrap" }}>
        <div className="setting__text" style={{ flexBasis: "100%" }}>
          <div className="setting__title">Timer tidur</div>
          <div className="setting__desc">
            {sleepMinutesLeft !== null ? `Musik berhenti dalam ${sleepMinutesLeft} menit` : "Hentikan musik setelah waktu tertentu"}
          </div>
        </div>
        <div className="chip-row" style={{ flexWrap: "wrap" }}>
          {SLEEP_OPTIONS.map((m) => (
            <button
              key={m}
              className="chip"
              aria-pressed={sleepMinutesLeft === m}
              onClick={() => setSleepTimer(sleepMinutesLeft === m ? null : m)}
            >
              {m} menit
            </button>
          ))}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const n = Math.round(Number(custom));
              if (n > 0 && n <= 720) {
                setSleepTimer(n);
                setCustom("");
              }
            }}
            style={{ display: "inline-flex", gap: 4 }}
          >
            <label className="sr-only" htmlFor="sleep-custom">
              Menit kustom
            </label>
            <input
              id="sleep-custom"
              className="input"
              type="number"
              inputMode="numeric"
              min={1}
              max={720}
              placeholder="Menit"
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              style={{ width: 88, minHeight: 32, borderRadius: 999, fontSize: 16 }}
            />
          </form>
          {sleepMinutesLeft !== null && (
            <button className="chip" onClick={() => setSleepTimer(null)}>
              Matikan
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
