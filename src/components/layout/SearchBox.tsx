"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { Clock3, Search, X } from "lucide-react";
import { getJSON, isAbort } from "@/lib/api";
import { storage } from "@/lib/storage";
import { useRouter } from "@/lib/router";
import { useAppUI } from "../AppUI";

type Option = { kind: "recent" | "suggest"; text: string };

/**
 * Global search field with live suggestions (combobox pattern).
 * Typing updates the search view (debounced); Enter or picking a suggestion
 * commits the query and stores it in recent searches.
 */
export function SearchBox({ autoFocus, compact }: { autoFocus?: boolean; compact?: boolean }) {
  const { view, navigate } = useRouter();
  const { registerSearchInput } = useAppUI();
  const routeQ = view.name === "search" ? view.q || "" : "";
  const [text, setText] = useState(routeQ);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [recent, setRecent] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const typingRef = useRef(false);
  const listId = useId();
  const [mod, setMod] = useState("Ctrl");
  useEffect(() => {
    if (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)) setMod("⌘");
  }, []);

  // Keep the field in sync when the route changes (back/forward, chips, genres).
  useEffect(() => {
    if (!typingRef.current) setText(routeQ);
  }, [routeQ]);

  useEffect(() => {
    registerSearchInput(inputRef.current);
    return () => registerSearchInput(null);
  }, [registerSearchInput]);

  // Debounced route update while typing.
  useEffect(() => {
    if (!typingRef.current) return;
    const t = setTimeout(() => {
      typingRef.current = false;
      const q = text.trim();
      if (view.name === "search") {
        if ((view.q || "") !== q) navigate({ name: "search", q: q || undefined, filter: view.filter }, { replace: true });
      } else if (q) {
        navigate({ name: "search", q });
      }
    }, 350);
    return () => clearTimeout(t);
  }, [text, view, navigate]);

  // Suggestions (debounced + abortable).
  useEffect(() => {
    const q = text.trim();
    if (!open || q.length < 2) {
      setSuggestions([]);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      getJSON<{ suggestions: string[] }>(`/api/suggest?q=${encodeURIComponent(q)}`, { signal: ctrl.signal, ttlMs: 10 * 60_000 })
        .then((d) => setSuggestions(Array.isArray(d.suggestions) ? d.suggestions.slice(0, 7) : []))
        .catch((e) => {
          if (!isAbort(e)) setSuggestions([]);
        });
    }, 180);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [text, open]);

  const options: Option[] = text.trim()
    ? suggestions.map((s) => ({ kind: "suggest", text: s }))
    : recent.slice(0, 6).map((s) => ({ kind: "recent", text: s }));

  const commit = (q: string) => {
    const clean = q.trim();
    typingRef.current = false;
    setOpen(false);
    setActive(-1);
    setText(clean);
    if (!clean) return;
    setRecent(storage.pushRecentSearch(clean));
    const filter = view.name === "search" ? view.filter : undefined;
    navigate({ name: "search", q: clean, filter }, { replace: view.name === "search" });
    inputRef.current?.blur();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((i) => (options.length ? (i + 1) % options.length : -1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (options.length ? (i - 1 + options.length) % options.length : -1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      commit(active >= 0 && options[active] ? options[active].text : text);
    } else if (e.key === "Escape") {
      if (open && options.length) {
        e.stopPropagation();
        setOpen(false);
        setActive(-1);
      } else {
        inputRef.current?.blur();
      }
    }
  };

  const showList = open && options.length > 0;

  return (
    <div className="topbar__search" style={compact ? undefined : { flex: "1 1 auto" }}>
      <form
        role="search"
        className="search-field"
        onSubmit={(e) => {
          e.preventDefault();
          commit(text);
        }}
      >
        <Search size={20} aria-hidden />
        <label htmlFor={`${listId}-input`} className="sr-only">
          Cari lagu, artis, album, atau playlist
        </label>
        <input
          id={`${listId}-input`}
          ref={inputRef}
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          placeholder="Mau dengar apa?"
          value={text}
          autoFocus={autoFocus}
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && active >= 0 ? `${listId}-opt-${active}` : undefined}
          onChange={(e) => {
            typingRef.current = true;
            setText(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => {
            setRecent(storage.getRecentSearches());
            setOpen(true);
          }}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={onKeyDown}
        />
        {text ? (
          <button
            type="button"
            className="icon-btn icon-btn--sm"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              typingRef.current = false;
              setText("");
              setSuggestions([]);
              if (view.name === "search") navigate({ name: "search", filter: view.filter }, { replace: true });
              inputRef.current?.focus();
            }}
            aria-label="Hapus teks pencarian"
          >
            <X size={18} />
          </button>
        ) : (
          <span className="kbd hide-sm" aria-hidden style={{ marginRight: 6 }}>
            {mod} K
          </span>
        )}
      </form>

      {showList && (
        <div className="suggest">
          <div className="suggest__label">{text.trim() ? "Saran" : "Pencarian terakhir"}</div>
          <ul id={listId} role="listbox" aria-label={text.trim() ? "Saran pencarian" : "Pencarian terakhir"} style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {options.map((o, i) => (
              <li key={`${o.kind}-${o.text}`} role="presentation">
                <button
                  id={`${listId}-opt-${i}`}
                  role="option"
                  aria-selected={i === active}
                  className="suggest__item"
                  tabIndex={-1}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => commit(o.text)}
                >
                  {o.kind === "recent" ? <Clock3 size={16} aria-hidden /> : <Search size={16} aria-hidden />}
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{o.text}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
