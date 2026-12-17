"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Copy, ExternalLink, X } from "lucide-react";
import type { PortfolioTreeNode } from "@/entities/graph/model/types";
import type { Language } from "@/entities/profile/model/types";
import { copy, t } from "@/shared/lib/i18n";

interface Props {
  node: PortfolioTreeNode;
  path: PortfolioTreeNode[];
  language: Language;
  onClose: () => void;
  onSelect: (id: string) => void;
  editContent?: ReactNode;
  onColorChange?: (color: string | undefined) => void;
}

const hexColor = /^#(?:[\da-f]{3}|[\da-f]{6})$/i;

function ColorField({ node, language, onChange }: { node: PortfolioTreeNode; language: Language; onChange: (color: string | undefined) => void }) {
  const [draft, setDraft] = useState(node.color ?? "#FFFFFF");
  useEffect(() => setDraft(node.color ?? "#FFFFFF"), [node.id, node.color]);
  const pickerColor = /^#[\da-f]{6}$/i.test(draft) ? draft : /^#[\da-f]{3}$/i.test(draft)
    ? `#${draft[1]}${draft[1]}${draft[2]}${draft[2]}${draft[3]}${draft[3]}` : "#FFFFFF";
  return <fieldset className="tree-editor-color"><legend>{language === "vi" ? "Màu node" : "Node Color"}</legend>
    <div><input type="color" aria-label={language === "vi" ? "Chọn màu node" : "Choose node color"} value={pickerColor} onChange={(event) => { setDraft(event.target.value.toUpperCase()); onChange(event.target.value.toUpperCase()); }} />
      <input type="text" aria-label={language === "vi" ? "Mã màu hex" : "Hex color"} value={draft} maxLength={7} onChange={(event) => { const value = event.target.value; setDraft(value); if (hexColor.test(value)) onChange(value.toUpperCase()); }} onBlur={() => { if (!hexColor.test(draft)) setDraft(node.color ?? "#FFFFFF"); }} />
      <button type="button" onClick={() => { setDraft("#FFFFFF"); onChange(undefined); }}>{language === "vi" ? "Đặt lại màu trắng" : "Reset to white"}</button>
    </div>
  </fieldset>;
}

export function TreeInspector({ node, path, language, onClose, onSelect, editContent, onColorChange }: Props) {
  const [copied, setCopied] = useState(false);
  const [closing, setClosing] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const c = copy[language];
  const modeLabel = editContent ? (language === "vi" ? "Chỉnh sửa" : "Edit") : c.details;
  const title = t(node.label, language).trim() || node.id;
  const summary = t(node.summary, language).trim();
  const content = t(node.content, language).trim();
  useEffect(() => {
    if (!previousFocusRef.current) previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.focus();
    return () => { if (closeTimerRef.current) clearTimeout(closeTimerRef.current); };
  }, []);
  useEffect(() => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = null;
    setClosing(false);
  }, [node.id]);
  useEffect(() => { setCopied(false); }, [node.id]);
  const endpoint = new URL("https://duongess.id.vn/");
  endpoint.searchParams.set("node", node.id);
  if (language === "en") endpoint.searchParams.set("lang", "en");

  function requestClose() {
    if (closing || closeTimerRef.current) return;
    const previous = previousFocusRef.current;
    if (previous?.isConnected && previous !== document.body) previous.focus({ preventScroll: true });
    else document.querySelector<HTMLElement>(".radial-canvas")?.focus({ preventScroll: true });
    setClosing(true);
    closeTimerRef.current = setTimeout(() => {
      closeTimerRef.current = null;
      onClose();
    }, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 240);
  }

  useEffect(() => {
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || document.querySelector(".tree-delete-backdrop")) return;
      event.preventDefault();
      requestClose();
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  });

  async function copyEndpoint() {
    try {
      await navigator.clipboard.writeText(endpoint.toString());
    } catch {
      const field = document.createElement("textarea");
      field.value = endpoint.toString();
      field.style.position = "fixed";
      field.style.opacity = "0";
      document.body.appendChild(field);
      field.select();
      document.execCommand("copy");
      field.remove();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  return <div className={`drawer-backdrop${closing ? " is-closing" : ""}`} onMouseDown={(event) => { if (event.target === event.currentTarget) requestClose(); }}>
    <aside className={`tree-inspector${editContent ? " is-editing" : ""}${closing ? " is-closing" : ""}`} role="dialog" aria-modal={!editContent && !closing} aria-hidden={closing} aria-label={`${title} ${modeLabel}`} onMouseDown={(event) => event.stopPropagation()}>
      <div className="drawer-inner">
        <div className="drawer-top"><span className="drawer-overline"><span className={`drawer-kind-dot kind-${node.kind}`} />{node.kind.toUpperCase()} / {modeLabel.toUpperCase()}</span><button ref={closeRef} className="drawer-close" aria-label={language === "vi" ? `Đóng ${modeLabel.toLowerCase()}` : `Close ${modeLabel.toLowerCase()}`} onClick={requestClose}><X size={19} /></button></div>
        <div className={`drawer-node-icon kind-${node.kind}`}>{node.kind === "root" ? "D." : title.slice(0, 1).toUpperCase()}</div>
        <nav className="drawer-breadcrumbs" aria-label={language === "vi" ? "Đường dẫn" : "Breadcrumbs"}>{path.map((item, index) => <span key={item.id}>{index > 0 && <b>/</b>}<button onClick={() => onSelect(item.id)} aria-current={item.id === node.id ? "page" : undefined}>{t(item.label, language).trim() || item.id}</button></span>)}</nav>
        <h2>{title}</h2>
        {editContent ? <>{editContent}{process.env.NODE_ENV === "development" && onColorChange && <ColorField node={node} language={language} onChange={onColorChange} />}</> : <>
        {summary && <p className="drawer-summary">{summary}</p>}
        {content && <div className="drawer-section"><span className="drawer-section-label">{c.about}</span><div className="drawer-content">{content}</div></div>}
        {node.tags?.length ? <div className="drawer-section"><span className="drawer-section-label">TAGS / {c.tech.toUpperCase()}</span><div className="drawer-tags">{node.tags.map((tag) => <span key={tag}>{tag}</span>)}</div></div> : null}
        {node.links?.some((link) => link.url?.trim()) ? <div className="drawer-section"><span className="drawer-section-label">LINKS</span><div className="drawer-links">{node.links.filter((link) => link.url?.trim()).map((link, index) => <a key={`${link.url}:${index}`} href={link.url} target="_blank" rel="noopener noreferrer"><span>{t(link.label, language).trim() || link.url}</span><ExternalLink size={16} /></a>)}</div></div> : null}
        <div className="drawer-share"><span className="drawer-section-label">SHAREABLE ENDPOINT</span><div><code>{endpoint.host}{endpoint.pathname}{endpoint.search}</code><button onClick={copyEndpoint} aria-label={copied ? c.copied : c.copyLink} title={copied ? c.copied : c.copyLink}>{copied ? <Check size={17} /> : <Copy size={17} />}</button></div></div>
        </>}
      </div>
    </aside>
  </div>;
}
