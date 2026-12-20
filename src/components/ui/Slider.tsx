"use client";

import React, { useCallback, useRef, useState } from "react";

/**
 * Accessible slider (role="slider") used for seek and volume.
 * - Pointer drag with capture; value is committed on release (onCommit) and
 *   streamed while dragging (onPreview) so seeking doesn't spam the player.
 * - Keyboard: arrows, PageUp/PageDown, Home/End.
 */
export function Slider({
  value,
  max,
  step = 1,
  bigStep,
  label,
  valueText,
  onCommit,
  onPreview,
  className = "",
  disabled,
}: {
  value: number;
  max: number;
  step?: number;
  bigStep?: number;
  label: string;
  valueText?: (v: number) => string;
  onCommit: (v: number) => void;
  onPreview?: (v: number | null) => void;
  className?: string;
  disabled?: boolean;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const safeMax = max > 0 ? max : 1;
  const shown = drag ?? value;
  const ratio = Math.max(0, Math.min(1, shown / safeMax));

  const valueAt = useCallback(
    (clientX: number) => {
      const el = ref.current;
      if (!el) return 0;
      const rect = el.getBoundingClientRect();
      const r = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      return r * safeMax;
    },
    [safeMax]
  );

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const v = valueAt(e.clientX);
    setDrag(v);
    onPreview?.(v);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (drag === null) return;
    const v = valueAt(e.clientX);
    setDrag(v);
    onPreview?.(v);
  };

  const end = (e: React.PointerEvent<HTMLDivElement>) => {
    if (drag === null) return;
    const v = valueAt(e.clientX);
    setDrag(null);
    onPreview?.(null);
    onCommit(v);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    const big = bigStep ?? safeMax / 10;
    let next: number | null = null;
    switch (e.key) {
      case "ArrowRight":
      case "ArrowUp":
        next = value + step;
        break;
      case "ArrowLeft":
      case "ArrowDown":
        next = value - step;
        break;
      case "PageUp":
        next = value + big;
        break;
      case "PageDown":
        next = value - big;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = safeMax;
        break;
    }
    if (next !== null) {
      e.preventDefault();
      e.stopPropagation();
      onCommit(Math.max(0, Math.min(safeMax, next)));
    }
  };

  return (
    <div
      ref={ref}
      className={`slider ${drag !== null ? "is-dragging" : ""} ${className}`}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={Math.round(safeMax)}
      aria-valuenow={Math.round(shown)}
      aria-valuetext={valueText ? valueText(shown) : undefined}
      aria-disabled={disabled || undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={end}
      onPointerCancel={end}
      onKeyDown={onKeyDown}
      style={{ ["--ratio" as string]: ratio, ["--pct" as string]: `${ratio * 100}%` }}
    >
      <div className="slider__track">
        <div className="slider__fill" />
      </div>
      <div className="slider__thumb" />
    </div>
  );
}
