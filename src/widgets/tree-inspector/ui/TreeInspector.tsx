"use client";

import { useEffect, useRef, useState } from "react";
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
}

export function TreeInspector({ node, path, language, onClose, onSelect }: Props) {
  const [copied, setCopied] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const c = copy[language];
  useEffect(() => { closeRef.current?.focus(); }, [node.id]);
  useEffect(() => { setCopied(false); }, [node.id]);
  const endpoint = new URL("https://duongess.id.vn/");
  endpoint.searchParams.set("node", node.id);
  if (language === "en") endpoint.searchParams.set("lang", "en");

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

  return <div className="drawer-backdrop" onMouseDown={onClose}>
    <aside className="tree-inspector" role="dialog" aria-modal="true" aria-label={`${t(node.label, language)} ${c.details}`} onMouseDown={(event) => event.stopPropagation()}>
      <div className="drawer-inner">
        <div className="drawer-top"><span className="drawer-overline"><span className={`drawer-kind-dot kind-${node.kind}`} />{node.kind.toUpperCase()} / {c.details.toUpperCase()}</span><button ref={closeRef} className="drawer-close" aria-label={language === "vi" ? "Đóng chi tiết" : "Close details"} onClick={onClose}><X size={19} /></button></div>
        <div className={`drawer-node-icon kind-${node.kind}`}>{node.kind === "root" ? "D." : t(node.label, language).slice(0, 1).toUpperCase()}</div>
        <nav className="drawer-breadcrumbs" aria-label={language === "vi" ? "Đường dẫn" : "Breadcrumbs"}>{path.map((item, index) => <span key={item.id}>{index > 0 && <b>/</b>}<button onClick={() => onSelect(item.id)} aria-current={item.id === node.id ? "page" : undefined}>{t(item.label, language)}</button></span>)}</nav>
        <h2>{t(node.label, language)}</h2>
        {node.summary && <p className="drawer-summary">{t(node.summary, language)}</p>}
        {node.content && <div className="drawer-section"><span className="drawer-section-label">{c.about}</span><div className="drawer-content">{t(node.content, language)}</div></div>}
        {node.tags?.length ? <div className="drawer-section"><span className="drawer-section-label">TAGS / {c.tech.toUpperCase()}</span><div className="drawer-tags">{node.tags.map((tag) => <span key={tag}>{tag}</span>)}</div></div> : null}
        {node.links?.length ? <div className="drawer-section"><span className="drawer-section-label">LINKS</span><div className="drawer-links">{node.links.map((link) => <a key={link.url} href={link.url} target="_blank" rel="noopener noreferrer"><span>{t(link.label, language)}</span><ExternalLink size={16} /></a>)}</div></div> : null}
        {node.socials?.length ? <div className="drawer-section"><span className="drawer-section-label">SOCIALS</span><div className="drawer-links">{node.socials.map((social) => <a key={social.id} href={social.url} target="_blank" rel="noopener noreferrer"><span>{social.label}</span><ExternalLink size={16} /></a>)}</div></div> : null}
        <div className="drawer-share"><span className="drawer-section-label">SHAREABLE ENDPOINT</span><div><code>{endpoint.host}{endpoint.pathname}{endpoint.search}</code><button onClick={copyEndpoint} aria-label={copied ? c.copied : c.copyLink} title={copied ? c.copied : c.copyLink}>{copied ? <Check size={17} /> : <Copy size={17} />}</button></div></div>
      </div>
    </aside>
  </div>;
}
