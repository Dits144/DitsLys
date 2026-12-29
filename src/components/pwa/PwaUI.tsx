"use client";

import React, { useEffect, useRef, useState } from "react";
import { Download, MoreVertical, RefreshCw, Share, SquarePlus, WifiOff, X } from "lucide-react";
import { usePlayer } from "@/context/PlayerContext";
import { Dialog } from "../ui/Dialog";
import { usePwa } from "./PwaProvider";

/* ---------------- Install guide ---------------- */

import type { GuideTab } from "./PwaProvider";

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="guide__step">
      <span className="guide__num" aria-hidden>
        {n}
      </span>
      <div>{children}</div>
    </li>
  );
}

export function InstallGuide() {
  const { guideOpen, setGuideOpen, guideTab, platform, canPromptInstall, promptInstall, isStandalone } = usePwa();
  const [tab, setTab] = useState<GuideTab>("ios");

  useEffect(() => {
    if (guideOpen) setTab(guideTab ?? (platform.os === "android" ? "android" : platform.os === "ios" ? "ios" : "desktop"));
  }, [guideOpen, guideTab, platform.os]);

  if (!guideOpen) return null;
  const close = () => setGuideOpen(false);
  const iosNotSafari = platform.os === "ios" && platform.browser !== "safari";

  return (
    <Dialog
      title="Pasang DitsLys"
      description={
        isStandalone
          ? "DitsLys sudah terbuka sebagai aplikasi di perangkat ini."
          : "Pasang ke layar utama supaya DitsLys terbuka layar penuh seperti aplikasi, tanpa bilah browser."
      }
      onClose={close}
      actions={
        <button className="btn btn--primary" onClick={close} data-autofocus>
          Selesai
        </button>
      }
    >
      <div className="chip-row" role="tablist" aria-label="Perangkat" style={{ marginBottom: 16 }}>
        <button role="tab" className="chip" aria-selected={tab === "ios"} onClick={() => setTab("ios")}>
          iPhone & iPad
        </button>
        <button role="tab" className="chip" aria-selected={tab === "android"} onClick={() => setTab("android")}>
          Android
        </button>
        <button role="tab" className="chip" aria-selected={tab === "desktop"} onClick={() => setTab("desktop")}>
          Komputer
        </button>
      </div>

      {tab === "desktop" ? (
        <div role="tabpanel">
          {canPromptInstall && platform.os === "other" && (
            <button
              className="btn btn--primary"
              style={{ marginBottom: 16 }}
              onClick={async () => {
                if ((await promptInstall()) === "accepted") close();
              }}
            >
              <Download size={18} aria-hidden /> Pasang sekarang
            </button>
          )}
          <ol className="guide__steps">
            <Step n={1}>
              Buka DitsLys di <strong>Chrome</strong> atau <strong>Edge</strong> (Windows, macOS, Linux, ChromeOS).
            </Step>
            <Step n={2}>
              Klik ikon pasang <SquarePlus size={16} className="guide__icon" aria-hidden /> di ujung kanan bilah alamat. Atau lewat menu:
              Chrome <strong>⋮ → Transmisikan, simpan, dan bagikan → Instal halaman sebagai aplikasi</strong>; Edge{" "}
              <strong>⋯ → Aplikasi → Instal situs ini sebagai aplikasi</strong>.
            </Step>
            <Step n={3}>DitsLys muncul di menu Start / Launchpad dan bisa disematkan ke taskbar atau Dock.</Step>
          </ol>
          <p className="guide__note">Di Safari macOS: menu <strong>File → Tambahkan ke Dock</strong>.</p>
        </div>
      ) : tab === "ios" ? (
        <div role="tabpanel">
          {iosNotSafari && (
            <p className="guide__note">
              Kamu sedang memakai {platform.browser === "chrome" ? "Chrome" : platform.browser === "edge" ? "Edge" : "browser lain"}. Langkahnya
              sama lewat tombol Bagikan; kalau pilihan “Tambah ke Layar Utama” tidak ada, buka link ini di Safari.
            </p>
          )}
          <ol className="guide__steps">
            <Step n={1}>
              Ketuk tombol <strong>Bagikan</strong> <Share size={16} className="guide__icon" aria-label="(ikon Bagikan)" /> di bilah Safari.
              Di iOS 26, tombol ini ada di menu <strong>⋯</strong> di bilah alamat.
            </Step>
            <Step n={2}>
              Gulir ke bawah, pilih <strong>Tambah ke Layar Utama</strong> <SquarePlus size={16} className="guide__icon" aria-hidden />.
            </Step>
            <Step n={3}>
              Pastikan <strong>Buka sebagai Aplikasi Web</strong> aktif (jika ada), lalu ketuk <strong>Tambah</strong>.
            </Step>
            <Step n={4}>Buka DitsLys dari ikon di layar utama.</Step>
          </ol>
          <div className="guide__limits">
            <strong>Yang perlu diketahui di iPhone:</strong> saat kamu balik ke Home, suara bisa putus sebentar lalu
            lanjut sendiri. Kalau masih diam setelah 15 detik, ketuk ▶ di layar kunci. Hasilnya bisa berbeda di tiap versi
            iOS. File lagumu sendiri di Koleksi → Musik Saya diputar tanpa putus. File tersimpan terpisah untuk Safari dan
            ikon layar utama, jadi tambahkan dari ikon DitsLys.
          </div>
        </div>
      ) : (
        <div role="tabpanel">
          {canPromptInstall ? (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 12, marginBottom: 16 }}>
              <p className="guide__note" style={{ margin: 0 }}>
                Browser kamu mendukung pemasangan langsung.
              </p>
              <button
                className="btn btn--primary"
                onClick={async () => {
                  const r = await promptInstall();
                  if (r === "accepted") close();
                }}
              >
                <Download size={18} aria-hidden /> Pasang sekarang
              </button>
            </div>
          ) : null}
          <ol className="guide__steps">
            <Step n={1}>
              Buka DitsLys di <strong>Chrome</strong>, lalu ketuk menu <MoreVertical size={16} className="guide__icon" aria-label="(ikon menu)" /> di
              kanan atas.
            </Step>
            <Step n={2}>
              Pilih <strong>Instal aplikasi</strong> atau <strong>Tambahkan ke layar utama</strong>.
            </Step>
            <Step n={3}>
              Ketuk <strong>Instal</strong>. DitsLys muncul di laci aplikasi dan layar utama.
            </Step>
          </ol>
          <p className="guide__note">
            Di Samsung Internet: menu <strong>≡</strong> → <strong>Tambahkan halaman ke</strong> → <strong>Layar Utama</strong>.
          </p>
        </div>
      )}
    </Dialog>
  );
}

/* ---------------- Install banner (home) ---------------- */

const DISMISS_KEY = "ditslys_install_dismissed_until";

export function InstallBanner() {
  const { isStandalone, platform, canPromptInstall, promptInstall, setGuideOpen, installed } = usePwa();
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    let until = 0;
    try {
      until = Number(localStorage.getItem(DISMISS_KEY) || 0);
    } catch {
      // ignore
    }
    setHidden(Date.now() < until);
  }, []);

  const mobile = platform.os === "ios" || platform.os === "android";
  if (hidden || isStandalone || installed || (!mobile && !canPromptInstall)) return null;

  const dismiss = () => {
    setHidden(true);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now() + 14 * 24 * 3600 * 1000));
    } catch {
      // ignore
    }
  };

  return (
    <div className="install-banner" role="region" aria-label="Pasang aplikasi">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icons/icon-192.png" alt="" width={40} height={40} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 700 }}>Pasang DitsLys</div>
        <div style={{ fontSize: "var(--fs-13)", color: "var(--text-2)" }}>Buka layar penuh dari layar utama, seperti aplikasi.</div>
      </div>
      <button
        className="btn btn--primary btn--sm"
        onClick={async () => {
          if (canPromptInstall) {
            const r = await promptInstall();
            if (r !== "unavailable") return;
          }
          setGuideOpen(true);
        }}
      >
        Pasang
      </button>
      <button className="icon-btn" onClick={dismiss} aria-label="Tutup ajakan pasang aplikasi">
        <X size={18} />
      </button>
    </div>
  );
}

/* ---------------- Network + update status ---------------- */

export function NetworkStatus() {
  const { online } = usePwa();
  const { showIslandToast } = usePlayer();
  const wasOffline = useRef(false);

  useEffect(() => {
    if (!online) {
      wasOffline.current = true;
      return;
    }
    if (wasOffline.current) {
      wasOffline.current = false;
      showIslandToast("Kembali online");
    }
  }, [online, showIslandToast]);

  if (online) return null;
  return (
    <div className="net-banner" role="status">
      <WifiOff size={16} aria-hidden />
      <span>Kamu offline. Musik Saya tetap bisa diputar; lagu lain butuh internet.</span>
    </div>
  );
}

export function UpdatePrompt() {
  const { updateReady, applyUpdate } = usePwa();
  const [dismissed, setDismissed] = useState(false);
  if (!updateReady || dismissed) return null;
  return (
    <div className="update-prompt" role="alert">
      <RefreshCw size={18} aria-hidden />
      <span style={{ flex: 1 }}>Versi baru DitsLys siap.</span>
      <button className="btn btn--primary btn--sm" onClick={applyUpdate}>
        Perbarui
      </button>
      <button className="icon-btn icon-btn--sm" onClick={() => setDismissed(true)} aria-label="Nanti saja">
        <X size={16} />
      </button>
    </div>
  );
}
