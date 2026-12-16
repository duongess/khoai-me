"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { ChevronRight } from "lucide-react";
import treeJson from "@/data/graph.json";
import { computeRadialLayout, filterVisibleLayout, getAncestorPath } from "@/entities/graph/lib/computeRadialLayout";
import type { PortfolioTreeNode } from "@/entities/graph/model/types";
import type { Language } from "@/entities/profile/model/types";
import { flattenTree, searchTree } from "@/features/node-search/lib/searchTree";
import { removeTreeNode, updateTreeNode } from "@/features/tree-editor/lib/treeEdits";
import type { TreeEditorProps } from "@/features/tree-editor/ui/TreeEditor";
import { readUrlState, writeUrlState } from "@/features/url-state-sync/lib/urlState";
import { t } from "@/shared/lib/i18n";
import { FloatingControls } from "@/widgets/floating-controls/ui/FloatingControls";
import { TreeInspector } from "@/widgets/tree-inspector/ui/TreeInspector";

const GraphCanvas = dynamic(() => import("@/widgets/knowledge-graph/ui/GraphCanvas"), { ssr: false });
const initialTree = treeJson as PortfolioTreeNode;
const DEV_VIEW_KEY = "khoai-me-dev-view";

interface DevViewSnapshot { expandedIds: string[]; selectedId: string | null; editorSelectedId: string | null }

function readDevView(): DevViewSnapshot | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(DEV_VIEW_KEY) ?? "null") as Partial<DevViewSnapshot> | null;
    if (!value || !Array.isArray(value.expandedIds)) return null;
    return {
      expandedIds: value.expandedIds.filter((id): id is string => typeof id === "string"),
      selectedId: typeof value.selectedId === "string" ? value.selectedId : null,
      editorSelectedId: typeof value.editorSelectedId === "string" ? value.editorSelectedId : null,
    };
  } catch { return null; }
}

function descendantsOf(node: PortfolioTreeNode): string[] {
  return (node.children ?? []).flatMap((child) => [child.id, ...descendantsOf(child)]);
}

export default function Home() {
  const [root, setRoot] = useState<PortfolioTreeNode>(initialTree);
  const [language, setLanguage] = useState<Language>("vi");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [highlightedLeafId, setHighlightedLeafId] = useState<string | null>(null);
  const [activeBranchId, setActiveBranchId] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [focusRequest, setFocusRequest] = useState<{ id: string; sequence: number } | null>(null);
  const [query, setQuery] = useState("");
  const [hydrated, setHydrated] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [editorSelectedId, setEditorSelectedId] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [Editor, setEditor] = useState<ComponentType<TreeEditorProps> | null>(null);
  const treeRef = useRef(root);
  const clickTimersRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const expandedIdsRef = useRef(expandedIds);
  treeRef.current = root;
  expandedIdsRef.current = expandedIds;
  const clearClickTimers = useCallback(() => {
    for (const timer of clickTimersRef.current.values()) clearTimeout(timer);
    clickTimersRef.current.clear();
  }, []);
  const byId = useMemo(() => new Map(flattenTree(root).map((node) => [node.id, node])), [root]);

  const fullLayout = useMemo(() => computeRadialLayout(root), [root]);
  const layout = useMemo(() => filterVisibleLayout(fullLayout, expandedIds), [fullLayout, expandedIds]);
  const selectedNode = selectedId ? byId.get(selectedId) ?? null : null;
  const selectedPath = selectedId ? getAncestorPath(root, selectedId) : [];
  const editorNode = editorSelectedId ? byId.get(editorSelectedId) ?? null : null;
  const editorPath = editorSelectedId ? getAncestorPath(root, editorSelectedId) : [];
  const highlightedPath = useMemo(() => highlightedLeafId ? getAncestorPath(root, highlightedLeafId) : [], [root, highlightedLeafId]);
  const highlightedNodeIds = useMemo(() => new Set(highlightedPath.map((node) => node.id)), [highlightedPath]);
  const highlightedEdgeKeys = useMemo(() => new Set(highlightedPath.slice(1).map((node, index) => `${highlightedPath[index].id}:${node.id}`)), [highlightedPath]);
  const pendingDeleteNode = pendingDeleteId ? byId.get(pendingDeleteId) ?? null : null;
  const breadcrumbTarget = selectedId ?? (activeBranchId && expandedIds.has(activeBranchId) ? activeBranchId : [...expandedIds].find((id) => id !== "root")) ?? null;
  const breadcrumbPath = breadcrumbTarget ? getAncestorPath(root, breadcrumbTarget) : [];
  const searchResults = useMemo(() => searchTree(root, query, language).map((node) => ({ node, path: getAncestorPath(root, node.id) })), [root, query, language]);
  const showControls = expandedIds.has("root") || selectedId !== null || editMode;

  useEffect(() => {
    if (process.env.NODE_ENV !== "development") return;
    void import("@/features/tree-editor/ui/TreeEditor").then((module) => setEditor(() => module.default));
    if (new URLSearchParams(window.location.search).get("edit") === "1") setEditMode(true);
  }, []);
  useEffect(() => () => clearClickTimers(), [clearClickTimers]);
  useEffect(() => {
    const clearHighlightOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && selectedId === null && (!editMode || editorSelectedId === null) && pendingDeleteId === null) {
        setHighlightedLeafId(null);
      }
    };
    window.addEventListener("keydown", clearHighlightOnEscape);
    return () => window.removeEventListener("keydown", clearHighlightOnEscape);
  }, [selectedId, editMode, editorSelectedId, pendingDeleteId]);
  useEffect(() => {
    if (highlightedLeafId && (byId.get(highlightedLeafId)?.children?.length || !byId.has(highlightedLeafId))) setHighlightedLeafId(null);
  }, [byId, highlightedLeafId]);
  useEffect(() => {
    setExpandedIds((current) => {
      const valid = [...current].filter((id) => byId.has(id));
      return valid.length === current.size ? current : new Set(valid);
    });
    setSelectedId((current) => current && !byId.has(current) ? null : current);
    setEditorSelectedId((current) => current && !byId.has(current) ? null : current);
  }, [byId]);
  useEffect(() => {
    if (process.env.NODE_ENV !== "development" || !hydrated) return;
    try { sessionStorage.setItem(DEV_VIEW_KEY, JSON.stringify({ expandedIds: [...expandedIds], selectedId, editorSelectedId })); }
    catch { /* The editor still works when session storage is unavailable. */ }
  }, [expandedIds, selectedId, editorSelectedId, hydrated]);

  function changeEditMode(active: boolean) {
    if (process.env.NODE_ENV !== "development") return;
    clearClickTimers();
    setEditMode(active);
    if (active) setSelectedId(null);
    else { setEditorSelectedId(null); setPendingDeleteId(null); }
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
    const child: PortfolioTreeNode = { id: childId, kind: "leaf", label: { vi: "Nút mới", en: "New node" } };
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
    requestFocus(path.at(-2)!.id);
  }

  function requestDeleteNode(id: string) {
    if (id !== "root" && byId.has(id)) setPendingDeleteId(id);
  }

  function confirmDeleteNode() {
    if (pendingDeleteId) deleteNode(pendingDeleteId);
    setPendingDeleteId(null);
  }

  function requestFocus(id: string) {
    setFocusRequest((current) => ({ id, sequence: (current?.sequence ?? 0) + 1 }));
  }

  function revealNode(id: string) {
    const path = getAncestorPath(root, id);
    if (!path.length) return;
    setExpandedIds((current) => new Set([...current, ...path.slice(0, -1).map((node) => node.id)]));
    setSelectedId(id);
    requestFocus(id);
  }

  function expandSubtree(node: PortfolioTreeNode) {
    const ancestors = getAncestorPath(root, node.id).map((ancestor) => ancestor.id);
    setExpandedIds((current) => new Set([...current, ...ancestors, ...descendantsOf(node)]));
    setSelectedId(null);
    setEditorSelectedId(null);
    setActiveBranchId(node.id);
    setFocusRequest(null);
  }

  function expandAll() {
    expandSubtree(root);
  }

  function handleCanvasNode(id: string) {
    const node = byId.get(id);
    if (!node) return;
    const pending = clickTimersRef.current.get(id);
    if (pending) {
      clearTimeout(pending);
      clickTimersRef.current.delete(id);
      if (!node.children?.length) {
        setSelectedId(null);
        setEditorSelectedId(null);
        setHighlightedLeafId((current) => current === id ? null : id);
        return;
      }
      if (id === "root") expandAll();
      else expandSubtree(node);
      return;
    }
    const timer = setTimeout(() => {
      clickTimersRef.current.delete(id);
      if (!getAncestorPath(treeRef.current, id).length) return;
      if (!node.children?.length) {
        if (editMode) selectForEdit(id);
        else revealNode(id);
        return;
      }
      if (expandedIdsRef.current.has(id)) {
        if (editMode) selectForEdit(id);
        else revealNode(id);
      } else {
        setExpandedIds((current) => new Set([...current, id]));
        setSelectedId(null);
        setEditorSelectedId(null);
        setActiveBranchId(id);
        setFocusRequest(null);
      }
    }, 220);
    clickTimersRef.current.set(id, timer);
  }

  useEffect(() => {
    const syncFromUrl = (initial: boolean) => {
      clearClickTimers();
      const state = readUrlState();
      const currentTree = treeRef.current;
      const ids = new Set(flattenTree(currentTree).map((node) => node.id));
      const saved = initial && process.env.NODE_ENV === "development" ? readDevView() : null;
      const id = state.nodeId && ids.has(state.nodeId) ? state.nodeId : saved?.selectedId && ids.has(saved.selectedId) ? saved.selectedId : null;
      const editorId = initial && new URLSearchParams(window.location.search).get("edit") === "1" && saved?.editorSelectedId && ids.has(saved.editorSelectedId) ? saved.editorSelectedId : null;
      const ancestorIds = [...(id ? getAncestorPath(currentTree, id).slice(0, -1) : []), ...(editorId ? getAncestorPath(currentTree, editorId).slice(0, -1) : [])].map((node) => node.id);
      setLanguage(state.language);
      setSelectedId(id);
      setEditorSelectedId(editorId);
      setExpandedIds(new Set([...(saved?.expandedIds.filter((nodeId) => ids.has(nodeId)) ?? []), ...ancestorIds]));
      setActiveBranchId(null);
      if (id || editorId) requestFocus(id ?? editorId!);
    };
    syncFromUrl(true);
    setHydrated(true);
    const onPopState = () => syncFromUrl(false);
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [clearClickTimers]);

  useEffect(() => { if (hydrated) writeUrlState({ nodeId: selectedId, language }); }, [selectedId, language, hydrated]);
  useEffect(() => { document.documentElement.lang = language; }, [language]);
  return <div className="tree-app is-graph">
    <GraphCanvas layout={layout} expandedIds={expandedIds} language={language} selectedId={editMode ? editorSelectedId : selectedId} activeBranchId={activeBranchId} focusRequest={focusRequest} editMode={editMode} highlightedNodeIds={highlightedNodeIds} highlightedEdgeKeys={highlightedEdgeKeys} onNode={handleCanvasNode} onBackgroundClick={() => setHighlightedLeafId(null)} onDetails={(id) => editMode ? selectForEdit(id) : revealNode(id)} onAddChild={addChild} onDeleteNode={requestDeleteNode} />
    {showControls && <div className="top-controls-stack">
      <FloatingControls language={language} query={query} results={searchResults} onQuery={setQuery} onSelect={(id) => editMode ? selectForEdit(id) : revealNode(id)} onLanguage={setLanguage} />
      {breadcrumbPath.length > 1 && <nav className="breadcrumb-hud hud-enter" aria-label={language === "vi" ? "Đường dẫn" : "Breadcrumbs"}>{breadcrumbPath.map((node, index) => <span key={node.id}>{index > 0 && <ChevronRight size={13} />}<button onClick={() => revealNode(node.id)} aria-current={index === breadcrumbPath.length - 1 ? "page" : undefined}>{t(node.label, language)}</button></span>)}</nav>}
    </div>}
    {!editMode && selectedNode && <TreeInspector node={selectedNode} path={selectedPath} language={language} onClose={() => setSelectedId(null)} onSelect={(id) => revealNode(id)} />}
    {Editor && <Editor tree={root} node={editorNode} path={editorPath} pendingDeleteNode={pendingDeleteNode} language={language} editMode={editMode} onMode={changeEditMode} onClose={() => setEditorSelectedId(null)} onSelect={selectForEdit} onPatch={patchNode} onRename={renameNode} onAddChild={addChild} onRequestDelete={requestDeleteNode} onConfirmDelete={confirmDeleteNode} onCancelDelete={() => setPendingDeleteId(null)} />}
    <span className="sr-only" aria-live="polite">{selectedNode ? t(selectedNode.label, language) : ""}</span>
  </div>;
}
