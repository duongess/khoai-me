"use client";

import { useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import type { PortfolioTreeNode } from "@/entities/graph/model/types";
import type { Language } from "@/entities/profile/model/types";
import { copy, t } from "@/shared/lib/i18n";

export interface SearchResult {
  node: PortfolioTreeNode;
  path: PortfolioTreeNode[];
}

interface Props {
  language: Language;
  query: string;
  results: SearchResult[];
  onQuery: (query: string) => void;
  onSelect: (id: string) => void;
  onLanguage: (language: Language) => void;
}

export function FloatingControls({ language, query, results, onQuery, onSelect, onLanguage }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  const c = copy[language];

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "/" && !(event.target instanceof HTMLInputElement) && !(event.target instanceof HTMLTextAreaElement)) {
        event.preventDefault(); inputRef.current?.focus();
      }
      if (event.key === "Escape" && document.activeElement === inputRef.current) {
        inputRef.current?.blur(); setFocused(false); onQuery("");
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onQuery]);

  function choose(id: string) {
    onSelect(id);
    onQuery("");
    setFocused(false);
    inputRef.current?.blur();
  }

  return <div className="floating-controls hud-enter" role="group" aria-label={language === "vi" ? "Điều khiển bản đồ" : "Map controls"}>
    <div className="floating-search">
      <button className="control-icon" aria-label={c.searchAll} onClick={() => inputRef.current?.focus()}><Search size={18} /></button>
      <input ref={inputRef} role="combobox" aria-autocomplete="list" value={query} onChange={(event) => onQuery(event.target.value)} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onKeyDown={(event) => { if (event.key === "Enter" && results[0]) choose(results[0].node.id); }} placeholder={c.searchAll} aria-label={c.searchAll} aria-expanded={focused && Boolean(query.trim())} aria-controls="tree-search-results" />
      {query ? <button className="control-icon clear-search" aria-label={c.clear} onClick={() => { onQuery(""); inputRef.current?.focus(); }}><X size={15} /></button> : <kbd>/</kbd>}
      {focused && query.trim() && <div id="tree-search-results" className="search-results" role="listbox" onMouseDown={(event) => event.preventDefault()}>
        {results.length ? results.map(({ node, path }) => <button key={node.id} role="option" aria-selected="false" onClick={() => choose(node.id)}><span className={`result-glyph kind-${node.kind}`} /><span className="result-copy"><strong>{t(node.label, language).trim() || node.id}</strong><small>{path.slice(0, -1).map((item) => t(item.label, language).trim() || item.id).join(" / ")}</small></span><span className="result-arrow">↗</span></button>) : <p>{c.noResults}</p>}
      </div>}
    </div>
    <div className="control-divider" />
    <div className="language-toggle" role="group" aria-label="Language">
      <button className={language === "vi" ? "is-active" : ""} aria-pressed={language === "vi"} onClick={() => onLanguage("vi")}>VI</button>
      <span>/</span>
      <button className={language === "en" ? "is-active" : ""} aria-pressed={language === "en"} onClick={() => onLanguage("en")}>EN</button>
    </div>
  </div>;
}
