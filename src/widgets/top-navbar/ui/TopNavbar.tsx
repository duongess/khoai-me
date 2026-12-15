"use client";

import { LayoutGrid, Network, Search, X } from "lucide-react";
import type { Language } from "@/entities/profile/model/types";
import type { ViewMode } from "@/features/url-state-sync/lib/urlState";
import { copy } from "@/shared/lib/i18n";

interface Props {
  language: Language;
  view: ViewMode;
  query: string;
  onLanguage: (language: Language) => void;
  onView: (view: ViewMode) => void;
  onQuery: (query: string) => void;
  onSearchEnter: () => void;
}

export function TopNavbar({ language, view, query, onLanguage, onView, onQuery, onSearchEnter }: Props) {
  const c = copy[language];
  return <header className="navbar">
    <div className="brand" aria-label="Duong home">
      <span className="brand-mark">d<span>.</span></span>
      <span className="brand-name">duong<span className="brand-muted"> / space</span></span>
    </div>
    <div className="navbar-actions">
      <label className="search-box">
        <Search size={17} aria-hidden="true" />
        <input value={query} onChange={(event) => onQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") onSearchEnter(); }} placeholder={c.search} aria-label={c.search} />
        {query && <button type="button" onClick={() => onQuery("")} aria-label={c.clear}><X size={15} /></button>}
        <kbd>/</kbd>
      </label>
      <div className="segmented view-switch" role="group" aria-label="View mode">
        <button className={view === "graph" ? "active" : ""} onClick={() => onView("graph")} aria-pressed={view === "graph"}><Network size={16} /><span>{c.graph}</span></button>
        <button className={view === "list" ? "active" : ""} onClick={() => onView("list")} aria-pressed={view === "list"}><LayoutGrid size={16} /><span>{c.classic}</span></button>
      </div>
      <div className="segmented language-switch" role="group" aria-label="Language">
        <button className={language === "vi" ? "active" : ""} onClick={() => onLanguage("vi")} aria-pressed={language === "vi"}>VI</button>
        <button className={language === "en" ? "active" : ""} onClick={() => onLanguage("en")} aria-pressed={language === "en"}>EN</button>
      </div>
    </div>
  </header>;
}
