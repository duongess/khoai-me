"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, ChevronRight, MousePointer2 } from "lucide-react";
import treeJson from "@/data/graph.json";
import { computeRadialLayout, getAncestorPath } from "@/entities/graph/lib/computeRadialLayout";
import type { PortfolioTreeNode } from "@/entities/graph/model/types";
import type { Language } from "@/entities/profile/model/types";
import { flattenTree, searchTree } from "@/features/node-search/lib/searchTree";
import { readUrlState, writeUrlState, type ViewMode } from "@/features/url-state-sync/lib/urlState";
import { copy, t } from "@/shared/lib/i18n";
import { FloatingControls } from "@/widgets/floating-controls/ui/FloatingControls";
import { TreeInspector } from "@/widgets/tree-inspector/ui/TreeInspector";
import { TreeListView } from "@/widgets/tree-list-view/ui/TreeListView";

const GraphCanvas = dynamic(() => import("@/widgets/knowledge-graph/ui/GraphCanvas"), { ssr: false });
const root = treeJson as PortfolioTreeNode;
const allNodes = flattenTree(root);
const byId = new Map(allNodes.map((node) => [node.id, node]));

function descendantsOf(node: PortfolioTreeNode): string[] {
  return (node.children ?? []).flatMap((child) => [child.id, ...descendantsOf(child)]);
}

export default function Home() {
  const [language, setLanguage] = useState<Language>("vi");
  const [view, setView] = useState<ViewMode>("graph");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeBranchId, setActiveBranchId] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set(["root"]));
  const [focusRequest, setFocusRequest] = useState<{ id: string; sequence: number } | null>(null);
  const [query, setQuery] = useState("");
  const [hydrated, setHydrated] = useState(false);
  const c = copy[language];

  const layout = useMemo(() => computeRadialLayout(root, expandedIds, 430), [expandedIds]);
  const selectedNode = selectedId ? byId.get(selectedId) ?? null : null;
  const selectedPath = selectedId ? getAncestorPath(root, selectedId) : [];
  const breadcrumbTarget = selectedId ?? (activeBranchId && expandedIds.has(activeBranchId) ? activeBranchId : [...expandedIds].find((id) => id !== "root")) ?? null;
  const breadcrumbPath = breadcrumbTarget ? getAncestorPath(root, breadcrumbTarget) : [];
  const searchResults = useMemo(() => searchTree(root, query, language).map((node) => ({ node, path: getAncestorPath(root, node.id) })), [query, language]);

  function requestFocus(id: string) {
    setFocusRequest((current) => ({ id, sequence: (current?.sequence ?? 0) + 1 }));
  }

  function revealNode(id: string, switchToGraph = false) {
    const path = getAncestorPath(root, id);
    if (!path.length) return;
    setExpandedIds((current) => new Set([...current, ...path.slice(0, -1).map((node) => node.id)]));
    setSelectedId(id);
    if (switchToGraph) setView("graph");
    requestFocus(id);
  }

  function handleCanvasNode(id: string) {
    const node = byId.get(id);
    if (!node) return;
    if (!node.children?.length) { revealNode(id); return; }
    const collapsing = expandedIds.has(id);
    if (collapsing && selectedId && selectedId !== id && getAncestorPath(root, selectedId).some((ancestor) => ancestor.id === id)) setSelectedId(null);
    setExpandedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) {
        next.delete(id);
        for (const descendant of descendantsOf(node)) next.delete(descendant);
      } else next.add(id);
      next.add("root");
      return next;
    });
    setActiveBranchId(collapsing ? getAncestorPath(root, id).at(-2)?.id ?? null : id);
    requestFocus(id);
  }

  useEffect(() => {
    const syncFromUrl = () => {
      const state = readUrlState();
      const id = state.nodeId && byId.has(state.nodeId) ? state.nodeId : null;
      setLanguage(state.language);
      setView(id ? "graph" : state.view);
      setSelectedId(id);
      setExpandedIds(new Set(["root", ...(id ? getAncestorPath(root, id).slice(0, -1).map((node) => node.id) : [])]));
      if (id) requestFocus(id);
    };
    syncFromUrl();
    setHydrated(true);
    window.addEventListener("popstate", syncFromUrl);
    return () => window.removeEventListener("popstate", syncFromUrl);
  }, []);

  useEffect(() => { if (hydrated) writeUrlState({ nodeId: selectedId, language, view }); }, [selectedId, language, view, hydrated]);
  useEffect(() => { document.documentElement.lang = language; }, [language]);
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setSelectedId(null); };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, []);

  function changeView(next: ViewMode) {
    setView(next);
    if (next === "graph" && selectedId) requestFocus(selectedId);
  }

  return <div className={`tree-app ${view === "graph" ? "is-graph" : "is-list"}`}>
    {view === "graph" ? <>
      <GraphCanvas root={root} layout={layout} expandedIds={expandedIds} language={language} selectedId={selectedId} activeBranchId={activeBranchId} activePath={breadcrumbPath} focusRequest={focusRequest} onNode={handleCanvasNode} onDetails={(id) => revealNode(id)} />
      <div className="map-wordmark"><span className="wordmark-symbol">D<span>.</span></span><span>DUONG <small>/ KNOWLEDGE MAP</small></span></div>
      {breadcrumbPath.length > 0 && <nav className="breadcrumb-hud" aria-label={language === "vi" ? "Đường dẫn" : "Breadcrumbs"}>{breadcrumbPath.map((node, index) => <span key={node.id}>{index > 0 && <ChevronRight size={13} />}<button onClick={() => revealNode(node.id)} aria-current={index === breadcrumbPath.length - 1 ? "page" : undefined}>{t(node.label, language)}</button></span>)}</nav>}
      {activeBranchId && byId.get(activeBranchId)?.children?.length && <div className="branch-action"><span className="branch-action-mark">+</span><div><small>{expandedIds.has(activeBranchId) ? c.collapse : c.expand}</small><strong>{t(byId.get(activeBranchId)!.label, language)}</strong></div><button onClick={() => revealNode(activeBranchId)}>{c.details}<ArrowUpRight size={14} /></button></div>}
      <div className="map-help"><MousePointer2 size={14} /><span>{language === "vi" ? "Chạm để mở nhánh · Kéo để khám phá" : "Tap to expand · Drag to explore"}</span><i /><span>{c.rootHint}</span></div>
    </> : <TreeListView root={root} language={language} onDetails={(id) => revealNode(id)} onGraph={(id) => revealNode(id, true)} />}
    <FloatingControls language={language} view={view} query={query} results={searchResults} onQuery={setQuery} onSelect={(id) => revealNode(id, true)} onView={changeView} onLanguage={setLanguage} />
    {selectedNode && <TreeInspector node={selectedNode} path={selectedPath} language={language} onClose={() => setSelectedId(null)} onSelect={(id) => revealNode(id)} />}
    <span className="sr-only" aria-live="polite">{selectedNode ? t(selectedNode.label, language) : ""}</span>
  </div>;
}
