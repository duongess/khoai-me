"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import ForceGraph2D, { type ForceGraphMethods } from "react-force-graph-2d";
import { nodeVisualBounds, WORLD_HEIGHT, WORLD_WIDTH } from "@/entities/graph/lib/computeRadialLayout";
import type { PortfolioTreeNode, RadialLayout } from "@/entities/graph/model/types";
import type { Language } from "@/entities/profile/model/types";
import { t } from "@/shared/lib/i18n";

type CanvasKind = PortfolioTreeNode["kind"] | "action";
interface CanvasAction {
  parentId: string;
  label: { vi: string; en: string };
  icon: string;
  type: "link" | "inspect" | "add" | "delete";
  url?: string;
  avatarUrl?: string;
}
interface CanvasNode {
  id: string;
  kind: CanvasKind;
  item?: PortfolioTreeNode;
  action?: CanvasAction;
  hiddenChildren: boolean;
  x: number;
  y: number;
  fx: number;
  fy: number;
}
interface CanvasLink { source: string | CanvasNode; target: string | CanvasNode; orbit?: boolean }
interface FocusRequest { id: string; sequence: number }

interface Props {
  layout: RadialLayout;
  expandedIds: ReadonlySet<string>;
  language: Language;
  selectedId: string | null;
  activeBranchId: string | null;
  focusRequest: FocusRequest | null;
  editMode: boolean;
  onNode: (id: string) => void;
  onDetails: (id: string) => void;
  onAddChild: (id: string) => void;
  onDeleteNode: (id: string) => void;
}

const colors: Record<CanvasKind, string> = {
  root: "#BEF264", category: "#5EEAD4", branch: "#67E8F9", leaf: "#B9C8CC", action: "#D9F99D",
};
const radii: Record<CanvasKind, number> = { root: 43, category: 21, branch: 17, leaf: 12, action: 15 };

function actionsForNode(node: PortfolioTreeNode, editMode: boolean): { id: string; action: CanvasAction }[] {
  const links = (node.links ?? []).map((link, index) => ({
    id: `link:${index}`,
    action: { parentId: node.id, label: link.label, icon: "link", url: link.url, avatarUrl: link.avatarUrl, type: "link" as const },
  }));
  const configured = (node.orbitActions ?? []).map((item) => ({
    id: `configured:${item.id}`,
    action: { parentId: node.id, label: item.label, icon: item.icon, url: item.url,
      type: item.actionType ?? (item.url ? "link" : "inspect") } as CanvasAction,
  }));
  const authoring = editMode ? [
    { id: "add", action: { parentId: node.id, label: { vi: "Thêm nút con", en: "Add child" }, icon: "plus", type: "add" as const } },
    ...(node.id === "root" ? [] : [{ id: "delete", action: { parentId: node.id, label: { vi: "Xóa nút", en: "Delete node" }, icon: "delete", type: "delete" as const } }]),
  ] : [];
  return [...links, ...configured, ...authoring];
}

function orbitGeometry(kind: PortfolioTreeNode["kind"], fanCount: number) {
  const stepAngle = Math.min(0.65, Math.PI / Math.max(fanCount - 1, 1));
  const bubbleClearance = radii.action * 2 + 10;
  const fanDistance = fanCount < 2 ? radii[kind] + 43 :
    Math.max(radii[kind] + 43, bubbleClearance / (2 * Math.sin(stepAngle / 2)));
  return { stepAngle, fanDistance, authoringDistance: fanDistance + 60 };
}

function minimumWorldZoom(width: number, height: number): number {
  return Math.max(width / WORLD_WIDTH, height / WORLD_HEIGHT);
}

function clampCamera(x: number, y: number, zoom: number, width: number, height: number) {
  const xLimit = Math.max(0, (WORLD_WIDTH - width / zoom) / 2);
  const yLimit = Math.max(0, (WORLD_HEIGHT - height / zoom) / 2);
  return { x: Math.max(-xLimit, Math.min(xLimit, x)), y: Math.max(-yLimit, Math.min(yLimit, y)) };
}

function viewportFit(layout: RadialLayout, width: number, height: number, focusId: string | null, language: Language) {
  if (layout.nodes.length === 1) {
    const minZoom = minimumWorldZoom(width, height);
    const zoom = Math.max(minZoom, Math.min(1.15, Math.max(2.5, minZoom)));
    return { zoom, x: 0, y: 0 };
  }
  const side = 90, top = 110, bottom = 90;
  const minX = Math.min(...layout.nodes.map((node) => node.x + nodeVisualBounds(node.data, language).left));
  const maxX = Math.max(...layout.nodes.map((node) => node.x + nodeVisualBounds(node.data, language).right));
  const minY = Math.min(...layout.nodes.map((node) => node.y + nodeVisualBounds(node.data, language).top));
  const maxY = Math.max(...layout.nodes.map((node) => node.y + nodeVisualBounds(node.data, language).bottom));
  const minZoom = minimumWorldZoom(width, height);
  const maxZoom = Math.max(2.5, minZoom);
  const availableWidth = Math.max(1, width - side * 2);
  const availableHeight = Math.max(1, height - top - bottom);
  const zoom = Math.max(minZoom, Math.min(maxZoom, 1.15,
    availableWidth / Math.max(1, maxX - minX), availableHeight / Math.max(1, maxY - minY)));
  const focus = layout.nodes.find((node) => node.id === focusId);
  let centerX = focus?.x ?? (minX + maxX) / 2;
  let centerY = focus?.y ?? ((minY + maxY) / 2 - (top - bottom) / (2 * zoom));
  const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
  if ((maxX - minX) * zoom <= availableWidth && (maxY - minY) * zoom <= availableHeight) {
    centerX = clamp(centerX, maxX - (width / 2 - side) / zoom, minX + (width / 2 - side) / zoom);
    centerY = clamp(centerY, maxY - (height / 2 - bottom) / zoom, minY + (height / 2 - top) / zoom);
  }
  return { zoom, ...clampCamera(centerX, centerY, zoom, width, height) };
}

function drawIntroCue(ctx: CanvasRenderingContext2D) {
  ctx.save();
  ctx.strokeStyle = "rgba(203, 213, 225, 0.58)";
  ctx.fillStyle = "rgba(226, 232, 240, 0.82)";
  ctx.lineWidth = 1.4;
  ctx.lineCap = "round";
  ctx.font = "600 12px Arial, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText("click click me", -170, -118);
  ctx.beginPath();
  ctx.moveTo(-142, -86);
  ctx.bezierCurveTo(-111, -95, -77, -76, -38, -22);
  ctx.stroke();
  const angle = Math.atan2(54, 39);
  ctx.beginPath();
  ctx.moveTo(-38, -22);
  ctx.lineTo(-38 - 10 * Math.cos(angle - 0.55), -22 - 10 * Math.sin(angle - 0.55));
  ctx.moveTo(-38, -22);
  ctx.lineTo(-38 - 10 * Math.cos(angle + 0.55), -22 - 10 * Math.sin(angle + 0.55));
  ctx.stroke();
  ctx.restore();
}

export default function GraphCanvas({ layout, expandedIds, language, selectedId, activeBranchId, focusRequest, editMode, onNode, onDetails, onAddChild, onDeleteNode }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const graphRef = useRef<ForceGraphMethods | undefined>(undefined);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cameraClampFrameRef = useRef<number | null>(null);
  const correctingCameraRef = useRef(false);
  const withinOrbitRef = useRef(false);
  const initializedRef = useRef(false);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [orbitNodeId, setOrbitNodeId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const avatarCacheRef = useRef(new Map<string, HTMLImageElement>());
  const attemptedAvatarUrlsRef = useRef(new Set<string>());

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    for (const { data } of layout.nodes) {
      for (const url of [data.avatarUrl, ...(data.links ?? []).map((link) => link.avatarUrl)]) {
        if (!url || attemptedAvatarUrlsRef.current.has(url)) continue;
        attemptedAvatarUrlsRef.current.add(url);
        const image = new Image();
        image.onload = () => avatarCacheRef.current.set(url, image);
        image.onerror = () => avatarCacheRef.current.delete(url);
        image.src = url;
      }
    }
  }, [layout]);

  useEffect(() => () => { if (closeTimerRef.current) clearTimeout(closeTimerRef.current); }, []);
  useEffect(() => () => { if (cameraClampFrameRef.current !== null) cancelAnimationFrame(cameraClampFrameRef.current); }, []);

  useEffect(() => {
    if (!size.width || !size.height || !layout.nodes.length) return;
    const frame = requestAnimationFrame(() => {
      const fit = viewportFit(layout, size.width, size.height, focusRequest?.id ?? null, language);
      const duration = initializedRef.current ? 360 : 0;
      graphRef.current?.zoom(fit.zoom, duration);
      graphRef.current?.centerAt(fit.x, fit.y, duration);
      initializedRef.current = true;
    });
    return () => cancelAnimationFrame(frame);
  }, [layout, size.width, size.height, focusRequest, language]);

  const graphData = useMemo(() => {
    const nodes: CanvasNode[] = layout.nodes.map((node) => ({
      id: node.id, kind: node.data.kind, item: node.data,
      hiddenChildren: Boolean(node.data.children?.length && !expandedIds.has(node.id)),
      x: node.x, y: node.y, fx: node.x, fy: node.y,
    }));
    const links: CanvasLink[] = layout.links.map((link) => ({ source: link.source, target: link.target }));
    const orbitParent = layout.nodes.find((node) => node.id === orbitNodeId);
    if (orbitParent) {
      const actions = actionsForNode(orbitParent.data, editMode);
      const fan = actions.filter(({ action }) => action.type !== "add" && action.type !== "delete");
      const authoring = actions.filter(({ action }) => action.type === "add" || action.type === "delete");
      const { stepAngle, fanDistance, authoringDistance } = orbitGeometry(orbitParent.data.kind, fan.length);
      const addBubble = ({ id, action }: (typeof actions)[number], angle: number, distance: number) => {
        const x = orbitParent.x + Math.cos(angle) * distance;
        const y = orbitParent.y + Math.sin(angle) * distance;
        const bubbleId = `orbit:${orbitParent.id}:${id}`;
        nodes.push({ id: bubbleId, kind: "action", action, hiddenChildren: false, x, y, fx: x, fy: y });
        links.push({ source: orbitParent.id, target: bubbleId, orbit: true });
      };
      fan.forEach((entry, index) => {
        const tier = Math.ceil(index / 2);
        const side = index % 2 === 1 ? 1 : -1;
        addBubble(entry, -Math.PI / 2 + tier * side * stepAngle, fanDistance);
      });
      authoring.forEach((entry, index) => {
        const angle = authoring.length === 1 ? -Math.PI / 2 : -Math.PI / 2 + (index === 0 ? -0.9 : 0.9);
        addBubble(entry, angle, authoringDistance);
      });
    }
    return { nodes, links };
  }, [layout, expandedIds, orbitNodeId, editMode]);

  function cancelClose() {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = null;
  }
  function scheduleClose() {
    if (!closeTimerRef.current) closeTimerRef.current = setTimeout(() => {
      if (!withinOrbitRef.current) setOrbitNodeId(null);
      closeTimerRef.current = null;
    }, 200);
  }
  function handlePointerMove(event: React.MouseEvent<HTMLDivElement>) {
    if (!orbitNodeId || !graphRef.current || !containerRef.current) return;
    const parent = layout.nodes.find((node) => node.id === orbitNodeId);
    if (!parent) return;
    const center = graphRef.current.graph2ScreenCoords(parent.x, parent.y);
    const bounds = containerRef.current.getBoundingClientRect();
    const x = event.clientX - bounds.left, y = event.clientY - bounds.top;
    const fanCount = actionsForNode(parent.data, editMode).filter(({ action }) => action.type !== "add" && action.type !== "delete").length;
    const geometry = orbitGeometry(parent.data.kind, fanCount);
    const distance = editMode ? geometry.authoringDistance : geometry.fanDistance;
    const safeRadius = (distance + radii.action + 19) * graphRef.current.zoom() + 10;
    withinOrbitRef.current = Math.hypot(x - center.x, y - center.y) <= safeRadius;
    if (withinOrbitRef.current) cancelClose();
    else scheduleClose();
  }

  function activateAction(action: CanvasAction) {
    if (action.type === "link" && action.url) window.open(action.url, "_blank", "noopener,noreferrer");
    if (action.type === "inspect") onDetails(action.parentId);
    if (action.type === "add") onAddChild(action.parentId);
    if (action.type === "delete") onDeleteNode(action.parentId);
    setOrbitNodeId(null);
  }

  function drawNode(node: CanvasNode, ctx: CanvasRenderingContext2D) {
    const x = node.x ?? node.fx, y = node.y ?? node.fy;
    const r = radii[node.kind];
    const avatar = node.item?.avatarUrl ? avatarCacheRef.current.get(node.item.avatarUrl) : null;
    const chosenColor = node.item?.color && /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(node.item.color) ? node.item.color : "#FFFFFF";
    const fallbackColor = chosenColor.length === 4 ? `#${chosenColor[1]}${chosenColor[1]}${chosenColor[2]}${chosenColor[2]}${chosenColor[3]}${chosenColor[3]}` : chosenColor;
    const color = node.kind === "action" ? node.action?.type === "delete" ? "#FDA4AF" : colors.action : avatar ? node.kind === "category" && node.id === "research" ? "#FBBF77" : colors[node.kind] : fallbackColor;
    const active = node.id === selectedId || node.id === hoveredId || node.id === activeBranchId;
    ctx.save();
    if (active || node.kind === "root") {
      ctx.beginPath(); ctx.arc(x, y, r + (node.kind === "root" ? 13 : 10), 0, Math.PI * 2);
      ctx.fillStyle = `${color}19`; ctx.fill();
      ctx.strokeStyle = `${color}80`; ctx.lineWidth = node.kind === "root" ? 1.5 : 1; ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = node.kind === "action" || avatar ? node.kind === "root" ? "#21342C" : "#172831" : fallbackColor;
    ctx.shadowColor = color; ctx.shadowBlur = node.kind === "root" ? 18 : active ? 12 : 4;
    ctx.fill(); ctx.shadowBlur = 0;
    ctx.strokeStyle = color; ctx.lineWidth = node.kind === "root" ? 3 : 2; ctx.stroke();

    if (node.kind === "action") {
      const actionAvatar = node.action?.avatarUrl ? avatarCacheRef.current.get(node.action.avatarUrl) : null;
      if (actionAvatar) {
        ctx.save(); ctx.beginPath(); ctx.arc(x, y, r - 3, 0, Math.PI * 2); ctx.clip();
        ctx.drawImage(actionAvatar, x - r + 3, y - r + 3, (r - 3) * 2, (r - 3) * 2);
        ctx.restore();
        ctx.restore();
        return;
      }
      const icon = node.action?.icon.toLowerCase();
      const glyph = icon === "github" ? "GH" : icon === "email" ? "@" : icon === "linkedin" ? "in" : icon === "cv" ? "CV" : icon === "plus" ? "+" : icon === "delete" ? "×" : icon === "info" ? "i" : "↗";
      ctx.fillStyle = color; ctx.font = "700 11px Arial, sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(glyph, x, y);
      ctx.restore();
      return;
    }
    if (avatar) {
      ctx.save(); ctx.beginPath(); ctx.arc(x, y, r - 3, 0, Math.PI * 2); ctx.clip();
      ctx.drawImage(avatar, x - r + 3, y - r + 3, (r - 3) * 2, (r - 3) * 2);
      ctx.restore();
    }
    if (node.kind === "root") {
      ctx.beginPath(); ctx.arc(x, y, r + 23, 0, Math.PI * 2);
      ctx.strokeStyle = `${color}29`; ctx.lineWidth = 1; ctx.stroke();
    }

    if (node.hiddenChildren) {
      ctx.beginPath(); ctx.arc(x + r * .72, y - r * .72, 8, 0, Math.PI * 2);
      ctx.fillStyle = "#D9F99D"; ctx.fill();
      ctx.fillStyle = "#17251B"; ctx.font = "700 12px Arial, sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("+", x + r * .72, y - r * .72);
    }

    const label = t(node.item!.label, language);
    const fontSize = node.kind === "root" ? 14 : 12;
    ctx.font = `${node.kind === "root" ? 700 : 600} ${fontSize}px Arial, sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "top";
    ctx.fillStyle = node.kind === "root" ? "#EAF5D4" : "#D4E4E6";
    ctx.fillText(label, x, y + r + 10, 150);
    ctx.restore();
  }

  return <div ref={containerRef} className="radial-canvas w-screen h-screen overflow-hidden" onMouseMove={handlePointerMove} onMouseLeave={() => { withinOrbitRef.current = false; scheduleClose(); }}>
    {size.width > 0 && <ForceGraph2D
      ref={graphRef}
      graphData={graphData}
      width={size.width}
      height={size.height}
      backgroundColor="rgba(0,0,0,0)"
      cooldownTicks={0}
      autoPauseRedraw={false}
      enableNodeDrag={false}
      minZoom={minimumWorldZoom(size.width, size.height)}
      maxZoom={Math.max(2.5, minimumWorldZoom(size.width, size.height))}
      nodeCanvasObjectMode={() => "replace"}
      nodeCanvasObject={(node, ctx) => drawNode(node as CanvasNode, ctx)}
      onRenderFramePost={(ctx) => { if (!expandedIds.has("root") && !selectedId && !editMode) drawIntroCue(ctx); }}
      nodePointerAreaPaint={(node, paintColor, ctx) => { const item = node as CanvasNode; ctx.fillStyle = paintColor; ctx.beginPath(); ctx.arc(item.x ?? item.fx, item.y ?? item.fy, radii[item.kind] + 9, 0, Math.PI * 2); ctx.fill(); }}
      nodeLabel={() => ""}
      linkColor={() => "rgba(148, 163, 184, 0.22)"}
      linkWidth={1.1}
      onZoom={({ k, x, y }) => {
        if (correctingCameraRef.current) return;
        const bounded = clampCamera(x, y, k, size.width, size.height);
        if (Math.abs(x - bounded.x) <= 0.1 && Math.abs(y - bounded.y) <= 0.1) return;
        if (cameraClampFrameRef.current !== null) return;
        cameraClampFrameRef.current = requestAnimationFrame(() => {
          cameraClampFrameRef.current = null;
          const graph = graphRef.current;
          const center = graph?.centerAt();
          const zoom = graph?.zoom();
          if (!graph || !center || !zoom) return;
          const next = clampCamera(center.x, center.y, zoom, size.width, size.height);
          if (Math.abs(center.x - next.x) <= 0.1 && Math.abs(center.y - next.y) <= 0.1) return;
          correctingCameraRef.current = true;
          try { graph.centerAt(next.x, next.y, 0); }
          finally { correctingCameraRef.current = false; }
        });
      }}
      onNodeHover={(raw) => { const node = raw as CanvasNode | null; setHoveredId(node?.kind === "action" ? node.action?.parentId ?? null : node?.id ?? null); if (node?.kind === "action") { withinOrbitRef.current = true; cancelClose(); } else if (node) { withinOrbitRef.current = true; cancelClose(); setOrbitNodeId(node.item && actionsForNode(node.item, editMode).length ? node.id : null); } else scheduleClose(); }}
      onNodeClick={(raw) => { const node = raw as CanvasNode; if (node.kind === "action") { if (node.action) activateAction(node.action); return; } setOrbitNodeId(node.item && actionsForNode(node.item, editMode).length ? node.id : null); onNode(node.id); }}
      onNodeRightClick={(raw, event) => { event.preventDefault(); const node = raw as CanvasNode; if (node.kind !== "action") onDetails(node.id); }}
      onBackgroundClick={() => { withinOrbitRef.current = false; setOrbitNodeId(null); }}
    />}
  </div>;
}
