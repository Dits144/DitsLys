"use client";

import React from "react";
import { ChevronLeft, Home, Library, Search, User } from "lucide-react";
import { useRouter, type View } from "@/lib/router";
import { usePageMetaValue } from "./PageMeta";

const ITEMS: { view: View; label: string; Icon: typeof Home; match: View["name"][] }[] = [
  { view: { name: "home" }, label: "Beranda", Icon: Home, match: ["home", "charts", "background"] },
  { view: { name: "search" }, label: "Cari", Icon: Search, match: ["search"] },
  { view: { name: "library" }, label: "Koleksi", Icon: Library, match: ["library", "liked", "recent", "playlist"] },
  { view: { name: "profile" }, label: "Profil", Icon: User, match: ["profile"] },
];

export function MobileNav() {
  const { view, navigate } = useRouter();
  return (
    <nav className="mobile-nav" aria-label="Navigasi utama">
      <ul>
        {ITEMS.map(({ view: v, label, Icon, match }) => {
          const active = match.includes(view.name);
          return (
            <li key={v.name}>
              <button
                className="mobile-nav__item"
                aria-current={active ? "page" : undefined}
                onClick={() => navigate(v)}
              >
                <Icon size={24} strokeWidth={active ? 2.4 : 1.9} aria-hidden />
                {label}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

const ROOTS: View["name"][] = ["home", "search", "library", "profile"];

/** Mobile header: back button on nested pages, page title fades in once you scroll. */
export function MobileTop({ scrolled }: { scrolled: boolean }) {
  const { view, back, canBack, navigate } = useRouter();
  const { title } = usePageMetaValue();
  const nested = !ROOTS.includes(view.name);
  if (!nested) return null;
  return (
    <div className="mobile-top" data-scrolled={scrolled}>
      <button
        className="icon-btn"
        onClick={() => (canBack ? back() : navigate({ name: "home" }, { replace: true }))}
        aria-label="Kembali"
        style={{ marginLeft: -8 }}
      >
        <ChevronLeft size={26} />
      </button>
      <span
        style={{
          fontWeight: 800,
          fontSize: "var(--fs-16)",
          opacity: scrolled ? 1 : 0,
          transition: "opacity var(--dur-2) var(--ease)",
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis",
        }}
        aria-hidden={!scrolled}
      >
        {title}
      </span>
    </div>
  );
}
