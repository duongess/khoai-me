"use client";

import { ArrowRight, ArrowUpRight, MapPin } from "lucide-react";
import type { GraphData } from "@/entities/graph/model/types";
import type { Language, ProfileInfo, ProjectItem } from "@/entities/profile/model/types";
import { copy, t } from "@/shared/lib/i18n";

interface Props {
  profile: ProfileInfo;
  projects: ProjectItem[];
  data: GraphData;
  language: Language;
  matchingIds: Set<string>;
  isFiltering: boolean;
  onSelect: (id: string) => void;
  onGraph: () => void;
}

export function ClassicCvView({ profile, projects, data, language, matchingIds, isFiltering, onSelect, onGraph }: Props) {
  const c = copy[language];
  const visibleProjects = projects.filter((project) => !isFiltering || matchingIds.has(project.id) || project.tags.some((tag) => matchingIds.has(`tech:${tag.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`)));
  const technologies = data.nodes.filter((node) => node.kind === "tech" && (!isFiltering || matchingIds.has(node.id)));
  return <main className="classic-view">
    <section className="classic-hero"><div><span className="eyebrow"><span className="eyebrow-dot" />PORTFOLIO / 2026</span><h1>{language === "vi" ? "Xin chào, mình là" : "Hello, I'm"}<br /><em>{profile.name}<span>.</span></em></h1><p>{t(profile.bio, language)}</p><div className="hero-meta"><span><MapPin size={15} />{t(profile.location, language)}</span><button onClick={onGraph}>{c.back}<ArrowUpRight size={15} /></button></div></div><div className="hero-orbit" aria-hidden="true"><div className="orbit orbit-one" /><div className="orbit orbit-two" /><span className="orbit-center">{profile.initials}</span><i className="orbit-node node-one" /><i className="orbit-node node-two" /><i className="orbit-node node-three" /></div></section>
    <section className="classic-section"><div className="section-heading"><div><span className="eyebrow">01 / {c.projects}</span><h2>{c.projects}</h2></div><span className="section-count">{visibleProjects.length.toString().padStart(2, "0")} ITEMS</span></div>{visibleProjects.length ? <div className="project-grid">{visibleProjects.map((project, index) => <button className="project-card" key={project.id} onClick={() => onSelect(project.id)}><div className="card-top"><span className="card-index">{String(index + 1).padStart(2, "0")}</span><ArrowUpRight size={19} /></div><div><span className="card-category">{t(project.category, language)} · {project.year}</span><h3>{project.name}</h3><p>{t(project.summary, language)}</p></div><div className="card-bottom">{project.tags.slice(0, 3).map((tag) => <span key={tag}>{tag}</span>)}<ArrowRight size={17} /></div></button>)}</div> : <p className="empty-results">{c.empty}</p>}</section>
    <div className="classic-lower"><section className="classic-section"><div className="section-heading"><div><span className="eyebrow">02 / {c.tech}</span><h2>{c.tech}</h2></div></div><div className="tech-cloud">{technologies.map((node) => <button key={node.id} onClick={() => onSelect(node.id)}>{node.label}<ArrowUpRight size={13} /></button>)}</div></section><section className="classic-section"><div className="section-heading"><div><span className="eyebrow">03 / {c.timeline}</span><h2>{c.timeline}</h2></div></div><div className="timeline">{profile.milestones.map((item) => <div className="timeline-item" key={item.year + item.title.en}><span>{item.year}</span><div><h3>{t(item.title, language)}</h3><p>{t(item.description, language)}</p></div></div>)}</div></section></div>
    <footer className="classic-footer"><span>duong / space</span><span>Built with curiosity · 2026</span></footer>
  </main>;
}
