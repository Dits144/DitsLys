"use client";

import React, { useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Keyboard, Moon, Sun, User, BarChart3 } from "lucide-react";
import { usePlayer } from "@/context/PlayerContext";
import { useRouter } from "@/lib/router";
import { useFocusTrap } from "../ui/Dialog";
import { SearchBox } from "./SearchBox";
import { usePageMetaValue } from "./PageMeta";

function ProfileMenu({ onClose, onShortcuts }: { onClose: () => void; onShortcuts: () => void }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const { theme, toggleTheme } = usePlayer();
  const { navigate } = useRouter();
  useFocusTrap(ref, onClose);
  return (
    <>
      <div style={{ position: "fixed", inset: 0, zIndex: 119 }} onMouseDown={onClose} />
      <div ref={ref} className="menu" role="menu" aria-label="Menu profil" style={{ position: "absolute", right: 0, top: 48, left: "auto" }}>
        <button
          role="menuitem"
          className="menu__item"
          onClick={() => {
            onClose();
            navigate({ name: "profile" });
          }}
        >
          <BarChart3 size={18} aria-hidden /> Profil & statistik
        </button>
        <button
          role="menuitem"
          className="menu__item"
          onClick={() => {
            toggleTheme();
            onClose();
          }}
        >
          {theme === "dark" ? <Sun size={18} aria-hidden /> : <Moon size={18} aria-hidden />}
          {theme === "dark" ? "Tema terang" : "Tema gelap"}
        </button>
        <button
          role="menuitem"
          className="menu__item"
          onClick={() => {
            onClose();
            onShortcuts();
          }}
        >
          <Keyboard size={18} aria-hidden /> Pintasan keyboard
        </button>
      </div>
    </>
  );
}

export function TopBar({ scrolled, onShortcuts }: { scrolled: boolean; onShortcuts: () => void }) {
  const { back, forward, canBack, canForward, view } = useRouter();
  const { title } = usePageMetaValue();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="topbar" data-scrolled={scrolled}>
      <button className="icon-btn icon-btn--filled icon-btn--sm" onClick={back} disabled={!canBack} aria-label="Kembali" title="Kembali">
        <ChevronLeft size={20} />
      </button>
      <button
        className="icon-btn icon-btn--filled icon-btn--sm"
        onClick={forward}
        disabled={!canForward}
        aria-label="Maju"
        title="Maju"
      >
        <ChevronRight size={20} />
      </button>
      {view.name !== "search" && <div className="topbar__title" style={{ marginLeft: 8, maxWidth: "30%" }} aria-hidden>{title}</div>}
      <div className="topbar__spacer" />
      <SearchBox compact />
      <div className="topbar__spacer" />
      <div style={{ position: "relative" }}>
        <button
          className="icon-btn icon-btn--filled"
          onClick={() => setMenuOpen((o) => !o)}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-label="Menu profil"
        >
          <User size={20} />
        </button>
        {menuOpen && <ProfileMenu onClose={() => setMenuOpen(false)} onShortcuts={onShortcuts} />}
      </div>
    </header>
  );
}
