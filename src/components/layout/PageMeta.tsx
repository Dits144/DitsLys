"use client";

import React, { createContext, useContext, useEffect, useState } from "react";

type Meta = { title: string; art?: string | null };

const PageMetaContext = createContext<{ meta: Meta; setMeta: (m: Meta) => void } | null>(null);

export function PageMetaProvider({ children }: { children: React.ReactNode }) {
  const [meta, setMeta] = useState<Meta>({ title: "" });
  return <PageMetaContext.Provider value={{ meta, setMeta }}>{children}</PageMetaContext.Provider>;
}

export function usePageMetaValue(): Meta {
  return useContext(PageMetaContext)?.meta ?? { title: "" };
}

/** Views declare their title (sticky header, document title) and artwork (page tint). */
export function usePageMeta(title: string, art?: string | null) {
  const ctx = useContext(PageMetaContext);
  const setMeta = ctx?.setMeta;
  useEffect(() => {
    setMeta?.({ title, art });
    document.title = title ? `${title} · DitsLys` : "DitsLys";
  }, [setMeta, title, art]);
}
