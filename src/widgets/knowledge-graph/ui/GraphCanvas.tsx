"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import ForceGraph2D, { type ForceGraphMethods } from "react-force-graph-2d";
import type { PortfolioSocial, PortfolioTreeNode, RadialLayout } from "@/entities/graph/model/types";
import type { Language } from "@/entities/profile/model/types";
import { t } from "@/shared/lib/i18n";

type CanvasKind = PortfolioTreeNode["kind"] | "social";
interface CanvasNode {
  id: string;
  kind: CanvasKind;
  item?: PortfolioTreeNode;
  social?: PortfolioSocial;
  hiddenChildren: boolean;
  x: number;
  y: number;
  fx: number;
  fy: number;
}
interface CanvasLink { source: string | CanvasNode; target: string | CanvasNode; orbit?: boolean }
interface FocusRequest { id: string; sequence: number }

interface Props {
  root: PortfolioTreeNode;
  layout: RadialLayout;
  expandedIds: ReadonlySet<string>;
  language: Language;
  selectedId: string | null;
  activeBranchId: string | null;
  activePath: PortfolioTreeNode[];
  focusRequest: FocusRequest | null;
  editMode: boolean;
  onNode: (id: string) => void;
  onDetails: (id: string) => void;
  onNodeDragEnd: (id: string, x: number, y: number) => void;
}

const colors: Record<CanvasKind, string> = {
  root: "#BEF264", category: "#5EEAD4", branch: "#67E8F9", leaf: "#B9C8CC", social: "#D9F99D",
};
const radii: Record<CanvasKind, number> = { root: 43, category: 21, branch: 17, leaf: 12, social: 17 };

function endpointId(endpoint: CanvasLink["source"] | number | undefined): string {
  return typeof endpoint === "object" ? endpoint.id : String(endpoint ?? "");
}

export default function GraphCanvas({ root, layout, expandedIds, language, selectedId, activeBranchId, activePath, focusRequest, editMode, onNode, onDetails, onNodeDragEnd }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const graphRef = useRef<ForceGraphMethods | undefined>(undefined);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const withinOrbitRef = useRef(false);
  const initializedRef = useRef(false);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [orbitOpen, setOrbitOpen] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [avatar, setAvatar] = useState<HTMLImageElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!root.avatarUrl) return;
    const image = new Image();
    image.onload = () => setAvatar(image);
    image.onerror = () => setAvatar(null);
    image.src = root.avatarUrl;
    return () => { image.onload = null; image.onerror = null; };
  }, [root.avatarUrl]);

  useEffect(() => () => { if (closeTimerRef.current) clearTimeout(closeTimerRef.current); }, []);

  useEffect(() => {
    if (!size.width || initializedRef.current) return;
    const timer = window.setTimeout(() => {
      if (!graphRef.current) return;
      graphRef.current.zoom(size.width < 700 ? 0.66 : 0.95, 0);
      if (!focusRequest) graphRef.current.centerAt(0, 0, 0);
      initializedRef.current = true;
    }, 180);
    return () => window.clearTimeout(timer);
  }, [size.width, focusRequest]);

  useEffect(() => {
    if (!focusRequest) return;
    const target = layout.nodes.find((node) => node.id === focusRequest.id);
    if (!target) return;
    const frame = requestAnimationFrame(() => graphRef.current?.centerAt(target.x, target.y, 540));
    return () => cancelAnimationFrame(frame);
  }, [focusRequest, layout]);

  const graphData = useMemo(() => {
    const nodes: CanvasNode[] = layout.nodes.map((node) => ({
      id: node.id, kind: node.data.kind, item: node.data,
      hiddenChildren: Boolean(node.data.children?.length && !expandedIds.has(node.id)),
      x: node.x, y: node.y, fx: node.x, fy: node.y,
    }));
    const links: CanvasLink[] = layout.links.map((link) => ({ source: link.source, target: link.target }));
    if (orbitOpen && !editMode) {
      for (const [index, social] of (root.socials ?? []).entries()) {
        const angle = index / Math.max(root.socials?.length ?? 1, 1) * Math.PI * 2 - Math.PI / 2;
        const x = Math.cos(angle) * 87, y = Math.sin(angle) * 87;
        nodes.push({ id: `social:${social.id}`, kind: "social", social, hiddenChildren: false, x, y, fx: x, fy: y });
        links.push({ source: root.id, target: `social:${social.id}`, orbit: true });
      }
    }
    return { nodes, links };
  }, [layout, expandedIds, orbitOpen, root, editMode]);

  const highlightedLinks = useMemo(() => new Set(activePath.slice(1).map((node, index) => `${activePath[index].id}->${node.id}`)), [activePath]);

  function cancelClose() {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = null;
  }
  function scheduleClose() {
    if (!closeTimerRef.current) closeTimerRef.current = setTimeout(() => {
      if (!withinOrbitRef.current) setOrbitOpen(false);
      closeTimerRef.current = null;
    }, 200);
  }
  function handlePointerMove(event: React.MouseEvent<HTMLDivElement>) {
    if (!orbitOpen || !graphRef.current || !containerRef.current) return;
    const center = graphRef.current.graph2ScreenCoords(0, 0);
    const bounds = containerRef.current.getBoundingClientRect();
    const x = event.clientX - bounds.left, y = event.clientY - bounds.top;
    withinOrbitRef.current = Math.hypot(x - center.x, y - center.y) <= 142 * graphRef.current.zoom() + 10;
    if (withinOrbitRef.current) cancelClose();
    else scheduleClose();
  }

  function drawNode(node: CanvasNode, ctx: CanvasRenderingContext2D, scale: number) {
    const x = node.x ?? node.fx, y = node.y ?? node.fy;
    const r = radii[node.kind];
    const color = node.kind === "category" && node.id === "research" ? "#FBBF77" : colors[node.kind];
    const active = node.id === selectedId || node.id === hoveredId || node.id === activeBranchId;
    ctx.save();
    if (active || node.kind === "root") {
      ctx.beginPath(); ctx.arc(x, y, r + (node.kind === "root" ? 13 : 10), 0, Math.PI * 2);
      ctx.fillStyle = `${color}19`; ctx.fill();
      ctx.strokeStyle = `${color}80`; ctx.lineWidth = node.kind === "root" ? 1.5 : 1; ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = node.kind === "root" ? "#21342C" : "#172831";
    ctx.shadowColor = color; ctx.shadowBlur = node.kind === "root" ? 28 : active ? 17 : 4;
    ctx.fill(); ctx.shadowBlur = 0;
    ctx.strokeStyle = color; ctx.lineWidth = node.kind === "root" ? 3 : 2; ctx.stroke();

    if (node.kind === "root") {
      if (avatar) {
        ctx.save(); ctx.beginPath(); ctx.arc(x, y, r - 4, 0, Math.PI * 2); ctx.clip();
        ctx.drawImage(avatar, x - r + 4, y - r + 4, (r - 4) * 2, (r - 4) * 2);
        ctx.restore();
      } else {
        ctx.fillStyle = "#D9F99D"; ctx.font = "700 25px Arial, sans-serif";
        ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("D.", x, y + 1);
      }
      ctx.beginPath(); ctx.arc(x, y, r + 23, 0, Math.PI * 2);
      ctx.strokeStyle = "#BEF26429"; ctx.lineWidth = 1; ctx.stroke();
    } else if (node.kind === "social") {
      const icon = node.social?.icon.toLowerCase();
      const glyph = icon === "github" ? "GH" : icon === "email" ? "@" : icon === "linkedin" ? "in" : icon === "cv" ? "CV" : node.social?.label.slice(0, 2).toUpperCase() ?? "↗";
      ctx.fillStyle = color; ctx.font = "700 10px Arial, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(glyph, x, y);
    } else {
      ctx.beginPath(); ctx.arc(x, y, node.kind === "leaf" ? 3.6 : 5, 0, Math.PI * 2);
      ctx.fillStyle = color; ctx.fill();
    }

    if (node.hiddenChildren) {
      ctx.beginPath(); ctx.arc(x + r * .72, y - r * .72, 8, 0, Math.PI * 2);
      ctx.fillStyle = "#D9F99D"; ctx.fill();
      ctx.fillStyle = "#17251B"; ctx.font = "700 12px Arial, sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("+", x + r * .72, y - r * .72);
    }

    const label = node.kind === "social" ? node.social?.label ?? "" : t(node.item!.label, language);
    const fontSize = node.kind === "root" ? 14 : node.kind === "social" ? 10 : 12;
    ctx.font = `${node.kind === "root" ? 700 : 600} ${fontSize / scale}px Arial, sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "top";
    ctx.fillStyle = node.kind === "root" ? "#EAF5D4" : "#D4E4E6";
    ctx.fillText(label, x, y + r + 10 / scale);
    ctx.restore();
  }

  return <div ref={containerRef} className="radial-canvas" onMouseMove={handlePointerMove} onMouseLeave={() => { withinOrbitRef.current = false; scheduleClose(); }}>
    {size.width > 0 && <ForceGraph2D
      ref={graphRef}
      graphData={graphData}
      width={size.width}
      height={size.height}
      backgroundColor="rgba(0,0,0,0)"
      cooldownTicks={0}
      autoPauseRedraw={false}
      enableNodeDrag={editMode}
      onNodeDragEnd={(raw) => { const node = raw as CanvasNode; if (node.kind !== "social") onNodeDragEnd(node.id, node.x, node.y); }}
      minZoom={0.42}
      maxZoom={2.4}
      nodeCanvasObjectMode={() => "replace"}
      nodeCanvasObject={(node, ctx, scale) => drawNode(node as CanvasNode, ctx, scale)}
      nodePointerAreaPaint={(node, paintColor, ctx) => { const item = node as CanvasNode; ctx.fillStyle = paintColor; ctx.beginPath(); ctx.arc(item.x ?? item.fx, item.y ?? item.fy, radii[item.kind] + 9, 0, Math.PI * 2); ctx.fill(); }}
      nodeLabel={(node) => { const item = node as CanvasNode; return item.kind === "social" ? item.social?.label ?? "" : t(item.item!.label, language); }}
      linkColor={(link) => { const item = link as CanvasLink; return item.orbit ? "#BEF26455" : highlightedLinks.has(`${endpointId(item.source)}->${endpointId(item.target)}`) ? "#BEF264" : "#52727A66"; }}
      linkWidth={(link) => { const item = link as CanvasLink; return highlightedLinks.has(`${endpointId(item.source)}->${endpointId(item.target)}`) ? 2.2 : 1.1; }}
      linkLineDash={(link) => (link as CanvasLink).orbit ? [2, 5] : null}
      onRenderFramePre={(ctx) => { ctx.save(); ctx.strokeStyle = "#80A8A316"; ctx.lineWidth = 1; for (const radius of [110, 220, 360]) { ctx.beginPath(); ctx.arc(0, 0, radius, 0, Math.PI * 2); ctx.stroke(); } ctx.restore(); }}
      onNodeHover={(raw) => { const node = raw as CanvasNode | null; setHoveredId(node?.id ?? null); if (editMode) return; if (node?.kind === "root" || node?.kind === "social") { withinOrbitRef.current = true; cancelClose(); setOrbitOpen(true); } else if (!withinOrbitRef.current) scheduleClose(); }}
      onNodeClick={(raw) => { const node = raw as CanvasNode; if (editMode) { onNode(node.id); return; } if (node.kind === "social") { if (node.social) window.open(node.social.url, "_blank", "noopener,noreferrer"); return; } if (node.kind === "root") { setOrbitOpen((value) => !value); return; } onNode(node.id); }}
      onNodeRightClick={(raw, event) => { event.preventDefault(); const node = raw as CanvasNode; if (node.kind !== "social") onDetails(node.id); }}
      onBackgroundClick={() => { withinOrbitRef.current = false; setOrbitOpen(false); }}
    />}
  </div>;
}
