"use client";

import { ArrowUpRight, Link2, X } from "lucide-react";
import type { GraphData, GraphNode } from "@/entities/graph/model/types";
import type { Language } from "@/entities/profile/model/types";
import { nodeColors } from "@/shared/config/theme";
import { copy, t } from "@/shared/lib/i18n";

interface Props {
  node: GraphNode | null;
  data: GraphData;
  language: Language;
  onClose: () => void;
  onSelect: (id: string) => void;
}

export function NodeInspector({ node, data, language, onClose, onSelect }: Props) {
  if (!node) return null;
  const c = copy[language];
  const links = node.project?.links || node.profile?.socialLinks || [];
  const relatedIds = data.edges.flatMap((edge) => edge.source === node.id ? [edge.target] : edge.target === node.id ? [edge.source] : []);
  const related = [...new Set(relatedIds)].map((id) => data.nodes.find((item) => item.id === id)).filter((item): item is GraphNode => Boolean(item));
  const description = node.project ? t(node.project.description, language) : node.profile ? t(node.profile.bio, language) : node.summary ? t(node.summary, language) : null;
  return <aside className="inspector" aria-label={`${node.label} details`}>
    <div className="inspector-scroll">
      <div className="inspector-top"><span className="eyebrow"><span className="eyebrow-dot" style={{ background: nodeColors[node.kind] }} />{node.kind === "root" ? c.about : c[node.kind]}</span><button className="icon-button" onClick={onClose} aria-label="Close details"><X size={18} /></button></div>
      <div className="inspector-icon" style={{ borderColor: nodeColors[node.kind], color: nodeColors[node.kind] }}>{node.kind === "root" ? node.profile?.initials : node.label.slice(0, 1).toUpperCase()}</div>
      <div className="inspector-title-row"><div><h2>{node.label}</h2><p className="inspector-subtitle">{node.project ? t(node.project.category, language) : node.profile ? t(node.profile.role, language) : node.kind === "tech" ? "Technology" : "Note"}</p></div>{node.year && <span className="year-pill">{node.year}</span>}</div>
      {node.project && <span className="status-pill"><span />{c.status[node.project.status]}</span>}
      {description && <p className="inspector-description">{description}</p>}
      {node.profile && <p className="profile-location">↗ {t(node.profile.location, language)}</p>}
      {node.project && <div className="inspector-section"><h3>{c.tech}</h3><div className="tag-row">{node.project.tags.map((tag) => <span className="tag" key={tag}>{tag}</span>)}</div></div>}
      {links.length > 0 && <div className="inspector-section"><h3>Links</h3><div className="external-links">{links.map((link) => <a href={link.url} target="_blank" rel="noopener noreferrer" key={link.url}><Link2 size={15} />{link.label}<ArrowUpRight size={14} /></a>)}</div></div>}
      <div className="inspector-section"><h3>{c.connections} <span>{related.length.toString().padStart(2, "0")}</span></h3><div className="related-list">{related.map((item) => <button key={item.id} onClick={() => onSelect(item.id)}><span className="related-dot" style={{ background: nodeColors[item.kind] }} /><span>{item.label}</span><ArrowUpRight size={15} /></button>)}</div></div>
    </div>
  </aside>;
}
