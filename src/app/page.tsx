"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { ArrowUpRight, ChevronRight, MousePointer2 } from "lucide-react";
import treeJson from "@/data/graph.json";
import { computeRadialLayout, getAncestorPath } from "@/entities/graph/lib/computeRadialLayout";
import type { PortfolioTreeNode } from "@/entities/graph/model/types";
import type { Language } from "@/entities/profile/model/types";
import { flattenTree, searchTree } from "@/features/node-search/lib/searchTree";
import { removeTreeNode, updateTreeNode } from "@/features/tree-editor/lib/treeEdits";
import type { TreeEditorProps } from "@/features/tree-editor/ui/TreeEditor";
import { readUrlState, writeUrlState, type ViewMode } from "@/features/url-state-sync/lib/urlState";
import { copy, t } from "@/shared/lib/i18n";
import { FloatingControls } from "@/widgets/floating-controls/ui/FloatingControls";
import { TreeInspector } from "@/widgets/tree-inspector/ui/TreeInspector";
import { TreeListView } from "@/widgets/tree-list-view/ui/TreeListView";

const GraphCanvas = dynamic(() => import("@/widgets/knowledge-graph/ui/GraphCanvas"), { ssr: false });
const initialTree = treeJson as PortfolioTreeNode;

function descendantsOf(node: PortfolioTreeNode): string[] {
  return (node.children ?? []).flatMap((child) => [child.id, ...descendantsOf(child)]);
}

export default function Home() {
  const [root, setRoot] = useState<PortfolioTreeNode>(initialTree);
  const [language, setLanguage] = useState<Language>("vi");
  const [view, setView] = useState<ViewMode>("graph");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeBranchId, setActiveBranchId] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set(["root"]));
  const [focusRequest, setFocusRequest] = useState<{ id: string; sequence: number } | null>(null);
  const [query, setQuery] = useState("");
  const [hydrated, setHydrated] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [editorSelectedId, setEditorSelectedId] = useState<string | null>(null);
  const [Editor, setEditor] = useState<ComponentType<TreeEditorProps> | null>(null);
  const c = copy[language];
  const treeRef = useRef(root);
  treeRef.current = root;
  const byId = useMemo(() => new Map(flattenTree(root).map((node) => [node.id, node])), [root]);

  const layout = useMemo(() => computeRadialLayout(root, expandedIds, 430), [root, expandedIds]);
  const selectedNode = selectedId ? byId.get(selectedId) ?? null : null;
  const selectedPath = selectedId ? getAncestorPath(root, selectedId) : [];
  const breadcrumbTarget = selectedId ?? (activeBranchId && expandedIds.has(activeBranchId) ? activeBranchId : [...expandedIds].find((id) => id !== "root")) ?? null;
  const breadcrumbPath = breadcrumbTarget ? getAncestorPath(root, breadcrumbTarget) : [];
  const searchResults = useMemo(() => searchTree(root, query, language).map((node) => ({ node, path: getAncestorPath(root, node.id) })), [root, query, language]);

  useEffect(() => {
    if (process.env.NODE_ENV !== "development") return;
    void import("@/features/tree-editor/ui/TreeEditor").then((module) => setEditor(() => module.default));
    if (new URLSearchParams(window.location.search).get("edit") === "1") { setEditMode(true); setView("graph"); }
  }, []);

  function changeEditMode(active: boolean) {
    if (process.env.NODE_ENV !== "development") return;
    setEditMode(active);
    if (active) { setSelectedId(null); setView("graph"); }
    const url = new URL(window.location.href);
    if (active) url.searchParams.set("edit", "1");
    else url.searchParams.delete("edit");
    window.history.replaceState(null, "", url);
  }

  function selectForEdit(id: string) {
    const path = getAncestorPath(root, id);
    if (!path.length) return;
    setExpandedIds((current) => new Set([...current, ...path.slice(0, -1).map((node) => node.id)]));
    setEditorSelectedId(id);
    setSelectedId(null);
    setView("graph");
    requestFocus(id);
  }

  function patchNode(id: string, patch: Partial<PortfolioTreeNode>) {
    setRoot((current) => updateTreeNode(current, id, (node) => ({ ...node, ...patch })));
  }

  function renameNode(id: string, nextId: string): string | null {
    if (id === "root") return "The root ID cannot change.";
    if (byId.has(nextId)) return `Node ID already exists: ${nextId}`;
    setRoot((current) => updateTreeNode(current, id, (node) => ({ ...node, id: nextId })));
    setExpandedIds((current) => { const next = new Set(current); if (next.delete(id)) next.add(nextId); return next; });
    setEditorSelectedId(nextId);
    if (activeBranchId === id) setActiveBranchId(nextId);
    if (selectedId === id) setSelectedId(nextId);
    return null;
  }

  function addChild(id: string) {
    const parent = byId.get(id);
    if (!parent) return;
    let childId = "new-node", number = 2;
    while (byId.has(childId)) childId = `new-node-${number++}`;
    const position = layout.nodes.find((node) => node.id === id);
    const angle = position ? Math.atan2(position.y, position.x) : 0;
    const child: PortfolioTreeNode = { id: childId, kind: "leaf", label: { vi: "Nút mới", en: "New node" }, fx: Math.round((position?.x ?? 0) + Math.cos(angle) * 95), fy: Math.round((position?.y ?? 0) + Math.sin(angle) * 95) };
    setRoot((current) => updateTreeNode(current, id, (node) => ({ ...node, kind: node.kind === "leaf" ? "branch" : node.kind, children: [...(node.children ?? []), child] })));
    setExpandedIds((current) => new Set([...current, "root", id]));
    setEditorSelectedId(childId);
    requestFocus(childId);
  }

  function deleteNode(id: string) {
    const path = getAncestorPath(root, id);
    if (path.length < 2) return;
    const node = path.at(-1)!;
    setRoot((current) => removeTreeNode(current, id));
    setExpandedIds((current) => { const next = new Set(current); for (const removed of [id, ...descendantsOf(node)]) next.delete(removed); return next; });
    setEditorSelectedId(path.at(-2)!.id);
    if (selectedId === id) setSelectedId(null);
    if (activeBranchId === id) setActiveBranchId(path.at(-2)!.id);
  }

  function resetLayout(id: string) {
    setRoot((current) => updateTreeNode(current, id, (node) => { const next = { ...node }; delete next.fx; delete next.fy; return next; }));
  }

  function finishNodeDrag(id: string, x: number, y: number) {
    if (id === "root" || !Number.isFinite(x) || !Number.isFinite(y)) return;
    patchNode(id, { fx: Math.round(x), fy: Math.round(y) });
  }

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
    if (editMode) { selectForEdit(id); return; }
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
      const currentTree = treeRef.current;
      const id = state.nodeId && flattenTree(currentTree).some((node) => node.id === state.nodeId) ? state.nodeId : null;
      setLanguage(state.language);
      setView(id ? "graph" : state.view);
      setSelectedId(id);
      setExpandedIds(new Set(["root", ...(id ? getAncestorPath(currentTree, id).slice(0, -1).map((node) => node.id) : [])]));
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
    if (editMode && next !== "graph") changeEditMode(false);
    setView(next);
    if (next === "graph" && selectedId) requestFocus(selectedId);
  }

  return <div className={`tree-app ${view === "graph" ? "is-graph" : "is-list"}`}>
    {view === "graph" ? <>
      <GraphCanvas root={root} layout={layout} expandedIds={expandedIds} language={language} selectedId={editMode ? editorSelectedId : selectedId} activeBranchId={activeBranchId} activePath={breadcrumbPath} focusRequest={focusRequest} editMode={editMode} onNode={handleCanvasNode} onDetails={(id) => editMode ? selectForEdit(id) : revealNode(id)} onNodeDragEnd={finishNodeDrag} />
      <div className="map-wordmark"><span className="wordmark-symbol">D<span>.</span></span><span>DUONG <small>/ KNOWLEDGE MAP</small></span></div>
      {breadcrumbPath.length > 0 && <nav className="breadcrumb-hud" aria-label={language === "vi" ? "Đường dẫn" : "Breadcrumbs"}>{breadcrumbPath.map((node, index) => <span key={node.id}>{index > 0 && <ChevronRight size={13} />}<button onClick={() => revealNode(node.id)} aria-current={index === breadcrumbPath.length - 1 ? "page" : undefined}>{t(node.label, language)}</button></span>)}</nav>}
      {!editMode && activeBranchId && byId.get(activeBranchId)?.children?.length && <div className="branch-action"><span className="branch-action-mark">+</span><div><small>{expandedIds.has(activeBranchId) ? c.collapse : c.expand}</small><strong>{t(byId.get(activeBranchId)!.label, language)}</strong></div><button onClick={() => revealNode(activeBranchId)}>{c.details}<ArrowUpRight size={14} /></button></div>}
      <div className="map-help"><MousePointer2 size={14} /><span>{language === "vi" ? "Chạm để mở nhánh · Kéo để khám phá" : "Tap to expand · Drag to explore"}</span><i /><span>{c.rootHint}</span></div>
    </> : <TreeListView root={root} language={language} onDetails={(id) => revealNode(id)} onGraph={(id) => revealNode(id, true)} />}
    <FloatingControls language={language} view={view} query={query} results={searchResults} onQuery={setQuery} onSelect={(id) => editMode ? selectForEdit(id) : revealNode(id, true)} onView={changeView} onLanguage={setLanguage} />
    {!editMode && selectedNode && <TreeInspector node={selectedNode} path={selectedPath} language={language} onClose={() => setSelectedId(null)} onSelect={(id) => revealNode(id)} />}
    {Editor && <Editor tree={root} node={editorSelectedId ? byId.get(editorSelectedId) ?? null : null} language={language} editMode={editMode} onMode={changeEditMode} onPatch={patchNode} onRename={renameNode} onAddChild={addChild} onDelete={deleteNode} onResetLayout={resetLayout} />}
    <span className="sr-only" aria-live="polite">{selectedNode ? t(selectedNode.label, language) : ""}</span>
  </div>;
}
