"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Shelf } from "@/types/music";
import { ShelfCards } from "./MediaCard";

/**
 * Titled section with a horizontally scrolling rail. Arrow buttons appear on
 * pointer devices and disable at the ends; touch users swipe.
 */
export function MusicSection({
  title,
  subtitle,
  action,
  children,
  rail = true,
  cardWidth,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  rail?: boolean;
  cardWidth?: number;
}) {
  const railRef = useRef<HTMLDivElement | null>(null);
  const [edges, setEdges] = useState({ start: true, end: true });
  const headingId = React.useId();

  const measure = useCallback(() => {
    const el = railRef.current;
    if (!el) return;
    const start = el.scrollLeft <= 4;
    const end = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
    setEdges((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
  }, []);

  useEffect(() => {
    const el = railRef.current;
    if (!el) return;
    measure();
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measure);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener("scroll", onScroll);
      ro.disconnect();
    };
  }, [measure]);

  const scrollBy = (dir: 1 | -1) => {
    const el = railRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth * 0.85, behavior: "smooth" });
  };

  return (
    <section className="section" aria-labelledby={headingId}>
      <div className="section__head">
        <div style={{ minWidth: 0 }}>
          <h2 className="section__title" id={headingId}>
            {title}
          </h2>
          {subtitle && <p className="section__sub">{subtitle}</p>}
        </div>
        <div className="section__tools">
          {action}
          {rail && !(edges.start && edges.end) && (
            <span className="hide-sm" style={{ display: "flex", gap: 4 }}>
              <button
                className="icon-btn icon-btn--sm icon-btn--filled"
                onClick={() => scrollBy(-1)}
                disabled={edges.start}
                aria-label="Geser ke kiri"
              >
                <ChevronLeft size={18} />
              </button>
              <button
                className="icon-btn icon-btn--sm icon-btn--filled"
                onClick={() => scrollBy(1)}
                disabled={edges.end}
                aria-label="Geser ke kanan"
              >
                <ChevronRight size={18} />
              </button>
            </span>
          )}
        </div>
      </div>
      {rail ? (
        <div
          ref={railRef}
          className="rail"
          style={cardWidth ? ({ ["--card-w" as string]: `${cardWidth}px` } as React.CSSProperties) : undefined}
        >
          {children}
        </div>
      ) : (
        children
      )}
    </section>
  );
}

export function ShelfSection({
  shelf,
  title,
  subtitle,
  action,
}: {
  shelf: Shelf;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  action?: React.ReactNode;
}) {
  if (!shelf.items.length) return null;
  return (
    <MusicSection title={title ?? shelf.title} subtitle={subtitle} action={action}>
      <ShelfCards items={shelf.items} />
    </MusicSection>
  );
}
