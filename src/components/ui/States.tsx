import React from "react";
import { AlertCircle } from "lucide-react";

export function EmptyState({
  icon,
  title,
  body,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  body?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="state">
      {icon && <div className="state__icon">{icon}</div>}
      <p className="state__title">{title}</p>
      {body && <p className="state__body">{body}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message?: string | null; onRetry?: () => void }) {
  return (
    <div className="state" role="alert">
      <div className="state__icon">
        <AlertCircle size={32} aria-hidden />
      </div>
      <p className="state__title">Konten tidak bisa dimuat</p>
      <p className="state__body">
        {message && message !== "Failed to fetch" ? message : "Periksa koneksi internet, lalu coba lagi."}
      </p>
      {onRetry && (
        <button className="btn btn--outline" onClick={onRetry}>
          Coba lagi
        </button>
      )}
    </div>
  );
}

export function RailSkeleton({ count = 6, round, withSub }: { count?: number; round?: boolean; withSub?: boolean }) {
  return (
    <div className="section" aria-hidden>
      <div className="skel skel-line" style={{ width: 180, height: 20, marginBottom: withSub ? 8 : 16 }} />
      {withSub && <div className="skel skel-line" style={{ width: 140, height: 12, marginBottom: 14 }} />}
      <div className="rail">
        {Array.from({ length: count }).map((_, i) => (
          <div key={i}>
            <div className="skel" style={{ aspectRatio: "1", borderRadius: round ? "50%" : undefined }} />
            <div className="skel skel-line" style={{ width: "80%", marginTop: 12, height: 14 }} />
            <div className="skel skel-line" style={{ width: "55%", marginTop: 8, height: 12 }} />
          </div>
        ))}
      </div>
    </div>
  );
}

export function RowsSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div aria-hidden>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, padding: "8px 0" }}>
          <div className="skel" style={{ width: 40, height: 40, borderRadius: 4, flexShrink: 0 }} />
          <div style={{ flex: 1 }}>
            <div className="skel skel-line" style={{ width: `${60 - (i % 3) * 10}%` }} />
            <div className="skel skel-line" style={{ width: `${35 - (i % 2) * 8}%`, marginTop: 8 }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function HeroSkeleton() {
  return (
    <div className="hero" aria-hidden>
      <div className="skel hero__art" />
      <div className="hero__meta" style={{ flex: 1 }}>
        <div className="skel skel-line" style={{ width: 80 }} />
        <div className="skel" style={{ width: "60%", height: 40, margin: "12px 0" }} />
        <div className="skel skel-line" style={{ width: 200 }} />
      </div>
    </div>
  );
}

export function Eq({ playing }: { playing: boolean }) {
  return (
    <span className={`eq ${playing ? "is-playing" : ""}`} aria-hidden>
      <span />
      <span />
      <span />
    </span>
  );
}
