"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { ChevronRight } from "lucide-react";
import treeJson from "@/data/graph.json";
import { getAncestorPath, recalculateLayout } from "@/entities/graph/lib/computeRadialLayout";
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

function descendantsOf(node: PortfolioTreeNode): string[] {
  return (node.children ?? []).flatMap((child) => [child.id, ...descendantsOf(child)]);
}

export default function Home() {
  const [root, setRoot] = useState<PortfolioTreeNode>(initialTree);
  const [language, setLanguage] = useState<Language>("vi");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeBranchId, setActiveBranchId] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [layoutRevision, setLayoutRevision] = useState(0);
  const [focusRequest, setFocusRequest] = useState<{ id: string; sequence: number } | null>(null);
  const [query, setQuery] = useState("");
  const [hydrated, setHydrated] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [editorSelectedId, setEditorSelectedId] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [Editor, setEditor] = useState<ComponentType<TreeEditorProps> | null>(null);
  const treeRef = useRef(root);
  const rootClickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  treeRef.current = root;
  const byId = useMemo(() => new Map(flattenTree(root).map((node) => [node.id, node])), [root]);

  const layout = useMemo(() => recalculateLayout(root, expandedIds, language, layoutRevision), [root, expandedIds, language, layoutRevision]);
  const selectedNode = selectedId ? byId.get(selectedId) ?? null : null;
  const selectedPath = selectedId ? getAncestorPath(root, selectedId) : [];
  const editorNode = editorSelectedId ? byId.get(editorSelectedId) ?? null : null;
  const editorPath = editorSelectedId ? getAncestorPath(root, editorSelectedId) : [];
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
  useEffect(() => () => { if (rootClickTimerRef.current) clearTimeout(rootClickTimerRef.current); }, []);

  function changeEditMode(active: boolean) {
    if (process.env.NODE_ENV !== "development") return;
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

  function recalculateGraph() {
    setLayoutRevision((current) => current + 1);
    requestFocus("root");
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

  function expandAll() {
    setExpandedIds(new Set(byId.keys()));
    setSelectedId(null);
    setEditorSelectedId(null);
    setActiveBranchId("root");
    requestFocus("root");
  }

  function handleCanvasNode(id: string) {
    if (id === "root") {
      if (rootClickTimerRef.current) {
        clearTimeout(rootClickTimerRef.current);
        rootClickTimerRef.current = null;
        expandAll();
        return;
      }
      const wasExpanded = expandedIds.has("root");
      if (!wasExpanded) {
        setExpandedIds((current) => new Set([...current, "root"]));
        setSelectedId(null);
        setActiveBranchId("root");
        requestFocus("root");
      }
      rootClickTimerRef.current = setTimeout(() => {
        rootClickTimerRef.current = null;
        if (editMode) selectForEdit("root");
        else if (wasExpanded) revealNode("root");
      }, 220);
      return;
    }
    const node = byId.get(id);
    if (!node) return;
    if (node.children?.length) {
      if (!expandedIds.has(id)) {
        const ancestors = getAncestorPath(root, id).map((ancestor) => ancestor.id);
        setExpandedIds((current) => new Set([...current, ...ancestors]));
        if (editMode) { setEditorSelectedId(id); setSelectedId(null); }
        else setSelectedId(id);
        setActiveBranchId(id);
        requestFocus(id);
        return;
      }
      if ((editMode ? editorSelectedId : selectedId) === id) {
        setExpandedIds((current) => { const next = new Set(current); next.delete(id); return next; });
        if (editMode) setEditorSelectedId(null);
        else setSelectedId(null);
        setActiveBranchId(null);
        requestFocus(id);
        return;
      }
    }
    if (editMode) selectForEdit(id);
    else revealNode(id);
  }

  useEffect(() => {
    const syncFromUrl = () => {
      const state = readUrlState();
      const currentTree = treeRef.current;
      const id = state.nodeId && flattenTree(currentTree).some((node) => node.id === state.nodeId) ? state.nodeId : null;
      setLanguage(state.language);
      setSelectedId(id);
      setExpandedIds(new Set(id ? getAncestorPath(currentTree, id).slice(0, -1).map((node) => node.id) : []));
      setActiveBranchId(null);
      if (id) requestFocus(id);
    };
    syncFromUrl();
    setHydrated(true);
    window.addEventListener("popstate", syncFromUrl);
    return () => window.removeEventListener("popstate", syncFromUrl);
  }, []);

  useEffect(() => { if (hydrated) writeUrlState({ nodeId: selectedId, language }); }, [selectedId, language, hydrated]);
  useEffect(() => { document.documentElement.lang = language; }, [language]);
  return <div className="tree-app is-graph">
    <GraphCanvas layout={layout} expandedIds={expandedIds} language={language} selectedId={editMode ? editorSelectedId : selectedId} activeBranchId={activeBranchId} focusRequest={focusRequest} editMode={editMode} onNode={handleCanvasNode} onDetails={(id) => editMode ? selectForEdit(id) : revealNode(id)} onAddChild={addChild} onDeleteNode={requestDeleteNode} />
    {showControls && <div className="top-controls-stack">
      <FloatingControls language={language} query={query} results={searchResults} onQuery={setQuery} onSelect={(id) => editMode ? selectForEdit(id) : revealNode(id)} onLanguage={setLanguage} />
      {breadcrumbPath.length > 1 && <nav className="breadcrumb-hud hud-enter" aria-label={language === "vi" ? "Đường dẫn" : "Breadcrumbs"}>{breadcrumbPath.map((node, index) => <span key={node.id}>{index > 0 && <ChevronRight size={13} />}<button onClick={() => revealNode(node.id)} aria-current={index === breadcrumbPath.length - 1 ? "page" : undefined}>{t(node.label, language)}</button></span>)}</nav>}
    </div>}
    {!editMode && selectedNode && <TreeInspector node={selectedNode} path={selectedPath} language={language} onClose={() => setSelectedId(null)} onSelect={(id) => revealNode(id)} />}
    {Editor && <Editor tree={root} node={editorNode} path={editorPath} pendingDeleteNode={pendingDeleteNode} language={language} editMode={editMode} onMode={changeEditMode} onClose={() => setEditorSelectedId(null)} onSelect={selectForEdit} onPatch={patchNode} onRename={renameNode} onAddChild={addChild} onRequestDelete={requestDeleteNode} onConfirmDelete={confirmDeleteNode} onCancelDelete={() => setPendingDeleteId(null)} onRecalculate={recalculateGraph} />}
    <span className="sr-only" aria-live="polite">{selectedNode ? t(selectedNode.label, language) : ""}</span>
  </div>;
}
