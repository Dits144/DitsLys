"use client";

import React, { useEffect, useState } from "react";
import { Apple, Check, Copy, Download, Laptop, Monitor, Share2, Smartphone } from "lucide-react";
import { usePlayer } from "@/context/PlayerContext";
import { usePageMeta } from "../layout/PageMeta";
import { usePwa, type GuideTab } from "../pwa/PwaProvider";

// Optional direct downloads. Set these on Vercel once you have built the files
// (see the native app plan); until then the buttons install the web app.
const APK_URL = process.env.NEXT_PUBLIC_ANDROID_APK_URL || "";
const DESKTOP_URL = process.env.NEXT_PUBLIC_DESKTOP_URL || "";

type Card = {
  id: GuideTab;
  title: string;
  icon: React.ReactNode;
  lead: string;
  points: string[];
};

const CARDS: Card[] = [
  {
    id: "android",
    title: "Android",
    icon: <Smartphone size={28} aria-hidden />,
    lead: "Pasang langsung dari Chrome. Muncul di laci aplikasi seperti aplikasi lain, tanpa Play Store.",
    points: ["Ukuran sangat kecil", "Update otomatis", "Kontrol musik di notifikasi"],
  },
  {
    id: "desktop",
    title: "Windows, Mac & Linux",
    icon: <Monitor size={28} aria-hidden />,
    lead: "Pasang dari Chrome atau Edge. Terbuka di jendela sendiri dan bisa disematkan ke taskbar atau Dock.",
    points: ["Pemutar mengambang", "Pintasan keyboard", "Update otomatis"],
  },
  {
    id: "ios",
    title: "iPhone & iPad",
    icon: <Apple size={28} aria-hidden />,
    lead: "Lewat Safari: tambahkan ke Layar Utama, lalu buka dari ikonnya.",
    points: ["Tanpa App Store", "Layar penuh, tanpa bilah browser", "Musik berhenti saat layar dikunci (batasan iOS)"],
  },
];

export function DownloadView() {
  usePageMeta("Unduh aplikasi");
  const pwa = usePwa();
  const { showIslandToast } = usePlayer();
  const [copied, setCopied] = useState(false);
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);

  const mine: GuideTab = pwa.platform.os === "android" ? "android" : pwa.platform.os === "ios" ? "ios" : "desktop";
  const ordered = [...CARDS].sort((a, b) => (a.id === mine ? -1 : b.id === mine ? 1 : 0));
  const installedHere = pwa.isStandalone || pwa.installed;

  const install = async (id: GuideTab) => {
    // The native install prompt only exists on the device's own platform (Chrome/Edge).
    if (id === mine && id !== "ios" && pwa.canPromptInstall) {
      const r = await pwa.promptInstall();
      if (r !== "unavailable") return;
    }
    pwa.openGuide(id);
  };

  const shareLink = async () => {
    const url = `${origin}/download`;
    const canShare = typeof (navigator as Partial<Navigator>).share === "function";
    if (canShare) {
      await navigator.share({ title: "DitsLys", text: "Pasang DitsLys di HP kamu", url }).catch(() => {});
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      showIslandToast("Link disalin");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showIslandToast("Link tidak bisa disalin di browser ini");
    }
  };

  return (
    <div className="dl">
      <header className="dl__hero">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icons/icon-192.png" alt="" width={88} height={88} className="dl__icon" />
        <div>
          <h1 className="dl__title">DitsLys di semua perangkatmu</h1>
          <p className="dl__lead">
            Satu aplikasi untuk HP dan komputer. Koleksi, playlist, dan pengaturan tersimpan di tiap perangkat; pindahkan lewat
            Cadangkan/Pulihkan di Profil.
          </p>
          {installedHere && (
            <p className="dl__installed">
              <Check size={16} aria-hidden /> DitsLys sudah terpasang di perangkat ini.
            </p>
          )}
        </div>
      </header>

      <div className="dl__grid">
        {ordered.map((c) => {
          const here = c.id === mine;
          const direct = c.id === "android" ? APK_URL : c.id === "desktop" ? DESKTOP_URL : "";
          return (
            <section key={c.id} className={`dl__card ${here ? "is-here" : ""}`} aria-labelledby={`dl-${c.id}`}>
              <div className="dl__card-head">
                <span className="dl__card-icon">{c.icon}</span>
                <div>
                  <h2 id={`dl-${c.id}`} className="dl__card-title">
                    {c.title}
                  </h2>
                  {here && <span className="dl__here">Perangkat ini</span>}
                </div>
              </div>
              <p className="dl__card-lead">{c.lead}</p>
              <ul className="dl__points">
                {c.points.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
              <div className="dl__actions">
                {c.id === "ios" ? (
                  <button className={`btn ${here ? "btn--primary" : "btn--outline"}`} onClick={() => pwa.openGuide("ios")}>
                    <Smartphone size={18} aria-hidden /> Cara pasang
                  </button>
                ) : (
                  <button className={`btn ${here ? "btn--primary" : "btn--outline"}`} onClick={() => install(c.id)}>
                    {c.id === "android" ? <Smartphone size={18} aria-hidden /> : <Laptop size={18} aria-hidden />}
                    {here && pwa.canPromptInstall && !installedHere ? "Pasang sekarang" : "Cara pasang"}
                  </button>
                )}
                {direct && (
                  <a className="btn btn--ghost" href={direct} download>
                    <Download size={18} aria-hidden /> {c.id === "android" ? "Unduh APK" : "Unduh installer"}
                  </a>
                )}
              </div>
            </section>
          );
        })}
      </div>

      {mine === "desktop" && (
        <section className="dl__send" aria-labelledby="dl-send">
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 id="dl-send" className="section__title" style={{ fontSize: "var(--fs-16)" }}>
              Pasang di HP juga
            </h2>
            <p className="page-sub" style={{ marginTop: 2 }}>
              Kirim link ini ke HP kamu, lalu buka di Chrome (Android) atau Safari (iPhone).
            </p>
            <code className="dl__url">{origin ? `${origin}/download` : "/download"}</code>
          </div>
          <button className="btn btn--outline" onClick={shareLink}>
            {copied ? <Check size={18} aria-hidden /> : typeof (navigator as Partial<Navigator>).share === "function" ? <Share2 size={18} aria-hidden /> : <Copy size={18} aria-hidden />}
            {copied ? "Disalin" : "Bagikan link"}
          </button>
        </section>
      )}

      <section className="section" aria-labelledby="dl-faq" style={{ marginTop: 32 }}>
        <h2 id="dl-faq" className="section__title" style={{ marginBottom: 12 }}>
          Pertanyaan umum
        </h2>
        <div className="settings">
          <details className="dl__faq">
            <summary>Apa bedanya dengan aplikasi dari Play Store atau App Store?</summary>
            <p>
              DitsLys dipasang langsung dari browser (aplikasi web progresif). Tampil layar penuh dengan ikon sendiri dan selalu
              versi terbaru, tanpa perlu update manual. Ukurannya juga jauh lebih kecil.
            </p>
          </details>
          <details className="dl__faq">
            <summary>Kenapa di iPhone harus lewat Safari?</summary>
            <p>
              Apple hanya mengizinkan aplikasi web dipasang dari tombol Bagikan di Safari (dan di iOS terbaru juga dari Chrome dan
              Edge). Saat dipasang, iOS menghentikan suara ketika layar dikunci. Kalau ingin musik tetap jalan di latar belakang,
              putar DitsLys langsung di tab Safari.
            </p>
          </details>
          <details className="dl__faq">
            <summary>Apakah koleksi saya ikut pindah?</summary>
            <p>
              Data disimpan di masing-masing perangkat. Untuk memindahkannya, buka Profil → Cadangkan data di perangkat lama, lalu
              Pulihkan data di perangkat baru.
            </p>
          </details>
        </div>
      </section>
    </div>
  );
}
