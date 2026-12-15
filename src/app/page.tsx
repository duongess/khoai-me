"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { ArrowDownRight, Compass, MousePointer2 } from "lucide-react";
import profileJson from "@/shared/data/profile.json";
import projectsJson from "@/shared/data/projects.json";
import type { Language, ProfileInfo, ProjectItem } from "@/entities/profile/model/types";
import { buildGraph } from "@/entities/graph/lib/buildGraph";
import { matchingNodeIds, type Category } from "@/features/graph-filter/lib/filterGraph";
import { readUrlState, writeUrlState, type ViewMode } from "@/features/url-state-sync/lib/urlState";
import { copy, t } from "@/shared/lib/i18n";
import { TopNavbar } from "@/widgets/top-navbar/ui/TopNavbar";
import { NodeInspector } from "@/widgets/node-inspector/ui/NodeInspector";
import { ClassicCvView } from "@/widgets/classic-cv-view/ui/ClassicCvView";

const GraphCanvas = dynamic(() => import("@/widgets/knowledge-graph/ui/GraphCanvas"), { ssr: false });
const profile = profileJson as ProfileInfo;
const projects = projectsJson as ProjectItem[];
const graph = buildGraph(profile, projects);

export default function Home() {
  const [language, setLanguage] = useState<Language>("vi");
  const [view, setView] = useState<ViewMode>("graph");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [category, setCategory] = useState<Category>("all");
  const [query, setQuery] = useState("");
  const [hydrated, setHydrated] = useState(false);
  const c = copy[language];
  const matchingIds = useMemo(() => matchingNodeIds(graph, category, query), [category, query]);
  const isFiltering = category !== "all" || Boolean(query.trim());
  const selectedNode = graph.nodes.find((node) => node.id === selectedId) || null;

  useEffect(() => {
    const syncFromUrl = () => {
      const state = readUrlState();
      setLanguage(state.language);
      setSelectedId(graph.nodes.some((node) => node.id === state.nodeId) ? state.nodeId : null);
      setView(!window.location.search.includes("view=") && !state.nodeId && window.innerWidth < 720 ? "list" : state.view);
    };
    syncFromUrl();
    setHydrated(true);
    window.addEventListener("popstate", syncFromUrl);
    return () => window.removeEventListener("popstate", syncFromUrl);
  }, []);

  useEffect(() => {
    if (hydrated) writeUrlState({ nodeId: selectedId, language, view });
  }, [selectedId, language, view, hydrated]);

  useEffect(() => { document.documentElement.lang = language; }, [language]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "/" && !(event.target instanceof HTMLInputElement)) {
        event.preventDefault(); document.querySelector<HTMLInputElement>(".search-box input")?.focus();
      }
      if (event.key === "Escape") { setSelectedId(null); document.querySelector<HTMLInputElement>(".search-box input")?.blur(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function selectNode(id: string | null) { setSelectedId(id); }
  function selectFromList(id: string) { setSelectedId(id); setView("graph"); }
  function focusFirstSearchResult() {
    const first = graph.nodes.find((node) => matchingIds.has(node.id) && node.kind !== "root");
    if (first) { setView("graph"); setSelectedId(first.id); }
  }

  return <div className="app-shell">
    <TopNavbar language={language} view={view} query={query} onLanguage={setLanguage} onView={setView} onQuery={setQuery} onSearchEnter={focusFirstSearchResult} />
    {view === "graph" ? <main className="graph-view">
      <div className="graph-heading"><span className="eyebrow"><span className="eyebrow-dot" />INTERACTIVE PORTFOLIO / 001</span><h1>{c.explore}<span>.</span></h1><p>{c.intro}</p></div>
      <div className="graph-stage"><GraphCanvas data={graph} selectedId={selectedId} matchingIds={matchingIds} isFiltering={isFiltering} onSelect={selectNode} />{isFiltering && matchingIds.size === 0 && <div className="graph-empty">{c.empty}</div>}</div>
      <div className="graph-filters"><span className="filter-label">FILTER /</span>{(["all", "project", "tech", "note"] as Category[]).map((item) => <button key={item} className={category === item ? "active" : ""} onClick={() => setCategory(item)}>{c[item]}</button>)}</div>
      <div className="graph-help"><span><MousePointer2 size={14} />{c.drag}</span><span><Compass size={15} />{c.scroll}</span></div>
      <div className="graph-hint"><span className="hint-line" /><ArrowDownRight size={16} /><span>{c.select}</span></div>
      <div className="graph-stats"><div><strong>{projects.length.toString().padStart(2, "0")}</strong><span>{c.project}</span></div><div><strong>{graph.nodes.filter((node) => node.kind === "tech").length.toString().padStart(2, "0")}</strong><span>{c.tech}</span></div><div><strong>{graph.edges.length.toString().padStart(2, "0")}</strong><span>{c.connections}</span></div></div>
    </main> : <ClassicCvView profile={profile} projects={projects} data={graph} language={language} matchingIds={matchingIds} isFiltering={isFiltering} onSelect={selectFromList} onGraph={() => setView("graph")} />}
    {selectedNode && <NodeInspector node={selectedNode} data={graph} language={language} onClose={() => setSelectedId(null)} onSelect={selectNode} />}
    <div className="sr-only" aria-live="polite">{selectedNode ? `${selectedNode.label}: ${selectedNode.summary ? t(selectedNode.summary, language) : ""}` : ""}</div>
  </div>;
}
