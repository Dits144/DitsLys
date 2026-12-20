"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { storage, type SavedCollection, type UiPrefs } from "@/lib/storage";
import type { Track } from "@/types/music";
import { Dialog } from "./ui/Dialog";

export type PanelKind = "nowplaying" | "lyrics" | "queue";

export type MenuTarget =
  | { kind: "track"; track: Track; playlistId?: string }
  | { kind: "collection"; item: Omit<SavedCollection, "savedAt"> }
  | { kind: "localPlaylist"; playlistId: string };

export type MenuAnchor = { x: number; y: number };

type ConfirmOpts = { title: string; body?: React.ReactNode; confirmLabel: string; danger?: boolean };
type PromptOpts = { title: string; label: string; initial?: string; placeholder?: string; confirmLabel: string };

interface AppUIValue {
  isMobile: boolean;
  prefs: UiPrefs;
  setPrefs: (patch: Partial<UiPrefs>) => void;
  panel: PanelKind | null;
  togglePanel: (kind: PanelKind) => void;
  closePanel: () => void;
  menu: { target: MenuTarget; anchor: MenuAnchor | null } | null;
  openMenu: (target: MenuTarget, anchor?: MenuAnchor | HTMLElement | null) => void;
  closeMenu: () => void;
  confirm: (opts: ConfirmOpts) => Promise<boolean>;
  prompt: (opts: PromptOpts) => Promise<string | null>;
  registerSearchInput: (el: HTMLInputElement | null) => void;
  focusSearch: () => boolean;
  karaokeOpen: boolean;
  setKaraokeOpen: (open: boolean) => void;
}

const AppUIContext = createContext<AppUIValue | null>(null);

export function useMediaQuery(query: string): boolean {
  const [match, setMatch] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const update = () => setMatch(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, [query]);
  return match;
}

export function AppUIProvider({ children }: { children: React.ReactNode }) {
  const isMobile = useMediaQuery("(max-width: 767px)");
  const [prefs, setPrefsState] = useState<UiPrefs>({
    sidebarCollapsed: false,
    rightPanelOpen: false,
    libraryView: "list",
    librarySort: "recent",
    island: true,
  });
  const [panel, setPanel] = useState<PanelKind | null>(null);
  const [karaokeOpen, setKaraokeOpen] = useState(false);
  const [menu, setMenu] = useState<AppUIValue["menu"]>(null);
  const [confirmState, setConfirmState] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null);
  const [promptState, setPromptState] = useState<(PromptOpts & { resolve: (v: string | null) => void }) | null>(null);
  const [promptText, setPromptText] = useState("");
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const p = storage.getUi();
    setPrefsState(p);
    if (p.rightPanelOpen) setPanel("nowplaying");
  }, []);

  const setPrefs = useCallback((patch: Partial<UiPrefs>) => {
    setPrefsState((prev) => {
      const next = { ...prev, ...patch };
      storage.setUi(next);
      return next;
    });
  }, []);

  const togglePanel = useCallback(
    (kind: PanelKind) => {
      setPanel((cur) => {
        const next = cur === kind ? null : kind;
        setPrefs({ rightPanelOpen: next !== null });
        return next;
      });
    },
    [setPrefs]
  );

  const closePanel = useCallback(() => {
    setPanel(null);
    setPrefs({ rightPanelOpen: false });
  }, [setPrefs]);

  const openMenu = useCallback((target: MenuTarget, anchor?: MenuAnchor | HTMLElement | null) => {
    let a: MenuAnchor | null = null;
    if (anchor instanceof HTMLElement) {
      const r = anchor.getBoundingClientRect();
      a = { x: r.right, y: r.bottom + 4 };
    } else if (anchor) {
      a = anchor;
    }
    setMenu({ target, anchor: a });
  }, []);

  const closeMenu = useCallback(() => setMenu(null), []);

  const confirm = useCallback(
    (opts: ConfirmOpts) => new Promise<boolean>((resolve) => setConfirmState({ ...opts, resolve })),
    []
  );

  const prompt = useCallback(
    (opts: PromptOpts) =>
      new Promise<string | null>((resolve) => {
        setPromptText(opts.initial || "");
        setPromptState({ ...opts, resolve });
      }),
    []
  );

  const registerSearchInput = useCallback((el: HTMLInputElement | null) => {
    searchInputRef.current = el;
  }, []);

  const focusSearch = useCallback(() => {
    const el = searchInputRef.current;
    if (el && el.offsetParent !== null) {
      el.focus();
      el.select();
      return true;
    }
    return false;
  }, []);

  const value = useMemo<AppUIValue>(
    () => ({
      isMobile,
      prefs,
      setPrefs,
      panel,
      togglePanel,
      closePanel,
      menu,
      openMenu,
      closeMenu,
      confirm,
      prompt,
      registerSearchInput,
      focusSearch,
      karaokeOpen,
      setKaraokeOpen,
    }),
    [isMobile, prefs, setPrefs, panel, togglePanel, closePanel, menu, openMenu, closeMenu, confirm, prompt, registerSearchInput, focusSearch, karaokeOpen]
  );

  const finishConfirm = (v: boolean) => {
    confirmState?.resolve(v);
    setConfirmState(null);
  };
  const finishPrompt = (v: string | null) => {
    promptState?.resolve(v);
    setPromptState(null);
  };

  return (
    <AppUIContext.Provider value={value}>
      {children}

      {confirmState && (
        <Dialog
          title={confirmState.title}
          description={confirmState.body}
          onClose={() => finishConfirm(false)}
          actions={
            <>
              <button className="btn btn--ghost" onClick={() => finishConfirm(false)}>
                Batal
              </button>
              <button
                className={`btn ${confirmState.danger ? "btn--danger" : "btn--primary"}`}
                onClick={() => finishConfirm(true)}
                data-autofocus
              >
                {confirmState.confirmLabel}
              </button>
            </>
          }
        />
      )}

      {promptState && (
        <Dialog
          title={promptState.title}
          onClose={() => finishPrompt(null)}
          actions={
            <>
              <button className="btn btn--ghost" type="button" onClick={() => finishPrompt(null)}>
                Batal
              </button>
              <button
                className="btn btn--primary"
                type="submit"
                form="prompt-form"
                disabled={!promptText.trim()}
              >
                {promptState.confirmLabel}
              </button>
            </>
          }
        >
          <form
            id="prompt-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (promptText.trim()) finishPrompt(promptText.trim());
            }}
          >
            <label className="field-label" htmlFor="prompt-input">
              {promptState.label}
            </label>
            <input
              id="prompt-input"
              className="input"
              value={promptText}
              maxLength={100}
              placeholder={promptState.placeholder}
              onChange={(e) => setPromptText(e.target.value)}
              data-autofocus
              autoComplete="off"
            />
          </form>
        </Dialog>
      )}
    </AppUIContext.Provider>
  );
}

export function useAppUI(): AppUIValue {
  const ctx = useContext(AppUIContext);
  if (!ctx) throw new Error("useAppUI must be used within AppUIProvider");
  return ctx;
}
