"use client";

import { createElement, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ForceGraph2D, { type ForceGraphMethods } from "react-force-graph-2d";
import dynamicIconImports from "lucide-react/dynamicIconImports.js";
import { nodeVisualBounds, visualNodeKind } from "@/entities/graph/lib/computeRadialLayout";
import type { PortfolioTreeNode, RadialLayout, WorldBounds } from "@/entities/graph/model/types";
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
  targetX: number;
  targetY: number;
  renderScale: number;
  renderAlpha: number;
  targetScale: number;
  targetAlpha: number;
  hoverRing: number;
  sproutOrder: number;
  isNew: boolean;
}
interface CanvasLink { source: string | CanvasNode; target: string | CanvasNode; orbit?: boolean }
interface FocusRequest { id: string; sequence: number }
interface NodeMotion {
  node: CanvasNode;
  x: number; y: number; scale: number; alpha: number;
  targetX: number; targetY: number; targetScale: number; targetAlpha: number;
  start: number; duration: number;
}
interface RingMotion { node: CanvasNode; from: number; to: number; start: number }
interface Camera { x: number; y: number; zoom: number }
interface PanPointer { id: number; x: number; y: number; time: number; distance: number; moved: boolean; startTarget: CanvasNode | null }

interface Props {
  layout: RadialLayout;
  expandedIds: ReadonlySet<string>;
  language: Language;
  selectedId: string | null;
  activeBranchId: string | null;
  focusRequest: FocusRequest | null;
  editMode: boolean;
  highlightedNodeIds: ReadonlySet<string>;
  highlightedEdgeKeys: ReadonlySet<string>;
  onNode: (id: string) => void;
  onBackgroundClick: () => void;
  onDetails: (id: string) => void;
  onAddChild: (id: string) => void;
  onDeleteNode: (id: string) => void;
}

const colors: Record<CanvasKind, string> = {
  root: "#BEF264", category: "#5EEAD4", branch: "#67E8F9", leaf: "#B9C8CC", action: "#D9F99D",
};
const radii: Record<CanvasKind, number> = { root: 43, category: 21, branch: 17, leaf: 12, action: 15 };
const easeOutCubic = (progress: number) => 1 - (1 - progress) ** 3;
const interpolate = (from: number, to: number, progress: number) => from + (to - from) * progress;
type LucideIconName = keyof typeof dynamicIconImports;
const lucideNames = new Map<string, LucideIconName>();
for (const name of Object.keys(dynamicIconImports) as LucideIconName[]) {
  lucideNames.set(name, name);
  lucideNames.set(name.split("-").map((part) => part[0].toUpperCase() + part.slice(1)).join(""), name);
}

function resolveNodeIcon(name?: string): LucideIconName | null {
  return name ? lucideNames.get(name) ?? null : null;
}

function nodeFillColor(color?: string): string {
  if (!color || !/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(color)) return "#FFFFFF";
  return color.length === 4 ? `#${color[1]}${color[1]}${color[2]}${color[2]}${color[3]}${color[3]}` : color;
}

function nodeIconColor(background: string, requested?: string): string {
  if (requested && CSS.supports("color", requested)) return requested;
  const channels = [1, 3, 5].map((index) => {
    const value = parseInt(background.slice(index, index + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  const luminance = channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  return luminance > 0.18 ? "#0f172a" : "#ffffff";
}

function actionsForNode(node: PortfolioTreeNode, editMode: boolean): { id: string; action: CanvasAction }[] {
  const links = (node.links ?? []).flatMap((link, index) => !link.url?.trim() ? [] : [{
    id: `link:${index}`,
    action: { parentId: node.id, label: { vi: link.label?.vi ?? "", en: link.label?.en ?? "" }, icon: "link", url: link.url, avatarUrl: link.avatarUrl, type: "link" as const },
  }]);
  const configured = (node.orbitActions ?? []).map((item) => ({
    id: `configured:${item.id}`,
    action: { parentId: node.id, label: { vi: item.label?.vi ?? "", en: item.label?.en ?? "" }, icon: item.icon ?? "", url: item.url,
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

function minimumWorldZoom(width: number, height: number, world: WorldBounds): number {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0 ||
      !Number.isFinite(world.width) || !Number.isFinite(world.height) || world.width <= 0 || world.height <= 0) return 1;
  return Math.max(width / world.width, height / world.height);
}

function clampCamera(x: number, y: number, zoom: number, width: number, height: number, world: WorldBounds) {
  const safeZoom = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  const safeWidth = Number.isFinite(width) && width > 0 ? width : 0;
  const safeHeight = Number.isFinite(height) && height > 0 ? height : 0;
  const clampAxis = (value: number, min: number, max: number) => {
    if (!Number.isFinite(min) || !Number.isFinite(max) || min > max) return 0;
    return Math.max(min, Math.min(max, Number.isFinite(value) ? value : 0));
  };
  return {
    x: clampAxis(x, world.minX + safeWidth / (2 * safeZoom), world.maxX - safeWidth / (2 * safeZoom)),
    y: clampAxis(y, world.minY + safeHeight / (2 * safeZoom), world.maxY - safeHeight / (2 * safeZoom)),
  };
}

function viewportFit(layout: RadialLayout, width: number, height: number, focusId: string | null,
  current?: { x: number; y: number; zoom: number }) {
  const world = layout.worldBounds;
  if (layout.nodes.length === 1) {
    const minZoom = minimumWorldZoom(width, height, world);
    const zoom = Math.max(minZoom, Math.min(1.15, Math.max(2.5, minZoom)));
    return { zoom, ...clampCamera(0, 0, zoom, width, height, world) };
  }
  const side = 90, top = 110, bottom = 90;
  const minX = Math.min(...layout.nodes.map((node) => node.x + nodeVisualBounds(node.data).left));
  const maxX = Math.max(...layout.nodes.map((node) => node.x + nodeVisualBounds(node.data).right));
  const minY = Math.min(...layout.nodes.map((node) => node.y + nodeVisualBounds(node.data).top));
  const maxY = Math.max(...layout.nodes.map((node) => node.y + nodeVisualBounds(node.data).bottom));
  const minZoom = minimumWorldZoom(width, height, world);
  const maxZoom = Math.max(2.5, minZoom);
  const availableWidth = Math.max(1, width - side * 2);
  const availableHeight = Math.max(1, height - top - bottom);
  const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
  if (current && (maxX - minX) * current.zoom <= availableWidth && (maxY - minY) * current.zoom <= availableHeight) {
    const x = clamp(current.x, maxX - (width / 2 - side) / current.zoom, minX + (width / 2 - side) / current.zoom);
    const y = clamp(current.y, maxY - (height / 2 - bottom) / current.zoom, minY + (height / 2 - top) / current.zoom);
    return { zoom: current.zoom, ...clampCamera(x, y, current.zoom, width, height, world) };
  }
  const zoom = Math.max(minZoom, Math.min(maxZoom, 1.15,
    availableWidth / Math.max(1, maxX - minX), availableHeight / Math.max(1, maxY - minY)));
  const focus = layout.nodes.find((node) => node.id === focusId);
  let centerX = focus?.x ?? (minX + maxX) / 2;
  let centerY = focus?.y ?? ((minY + maxY) / 2 - (top - bottom) / (2 * zoom));
  if ((maxX - minX) * zoom <= availableWidth && (maxY - minY) * zoom <= availableHeight) {
    centerX = clamp(centerX, maxX - (width / 2 - side) / zoom, minX + (width / 2 - side) / zoom);
    centerY = clamp(centerY, maxY - (height / 2 - bottom) / zoom, minY + (height / 2 - top) / zoom);
  }
  return { zoom, ...clampCamera(centerX, centerY, zoom, width, height, world) };
}

function drawIntroCue(ctx: CanvasRenderingContext2D, rootExpanded: boolean, bob: number) {
  if (rootExpanded) return;
  ctx.save();
  try {
    ctx.translate(bob * 0.75, bob * 0.66);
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
  } finally {
    ctx.restore();
  }
}

export default function GraphCanvas({ layout, expandedIds, language, selectedId, activeBranchId, focusRequest, editMode, highlightedNodeIds, highlightedEdgeKeys, onNode, onBackgroundClick, onDetails, onAddChild, onDeleteNode }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const graphRef = useRef<ForceGraphMethods | undefined>(undefined);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const orbitExitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const correctingCameraRef = useRef(false);
  const motionFrameRef = useRef<number | null>(null);
  const targetCameraRef = useRef<Camera | null>(null);
  const renderCameraRef = useRef<Camera | null>(null);
  const lastAppliedCameraRef = useRef<Camera | null>(null);
  const panPointerRef = useRef<PanPointer | null>(null);
  const panVelocityRef = useRef({ x: 0, y: 0 });
  const lastFrameTimeRef = useRef<number | null>(null);
  const worldBoundsRef = useRef(layout.worldBounds);
  const viewportSizeRef = useRef({ width: 0, height: 0 });
  const isPanningRef = useRef(false);
  const movingPointerTargetRef = useRef<{ id: string; x: number; y: number; time: number } | null>(null);
  const idlePauseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const libraryRunningRef = useRef(true);
  const renderedNodesRef = useRef(new Map<string, CanvasNode>());
  const nodeMotionsRef = useRef(new Map<string, NodeMotion>());
  const ringMotionsRef = useRef<RingMotion[]>([]);
  const animationTimeRef = useRef(0);
  const cameraMotionEndRef = useRef(0);
  const introExpandedRef = useRef(expandedIds.has("root"));
  const reducedMotionRef = useRef(false);
  const withinOrbitRef = useRef(false);
  const initializedRef = useRef(false);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [orbitNodeId, setOrbitNodeId] = useState<string | null>(null);
  const [orbitClosing, setOrbitClosing] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [hoveredBubble, setHoveredBubble] = useState(false);
  const hoveredIdRef = useRef<string | null>(null);
  const hoveredBubbleRef = useRef(false);
  const [isPanning, setIsPanning] = useState(false);
  const avatarCacheRef = useRef(new Map<string, HTMLImageElement>());
  const attemptedAvatarUrlsRef = useRef(new Set<string>());
  const iconCacheRef = useRef(new Map<string, HTMLImageElement>());
  const attemptedIconsRef = useRef(new Set<string>());
  worldBoundsRef.current = layout.worldBounds;
  viewportSizeRef.current = size;
  const cursor = isPanning ? "grabbing" : hoveredId !== null || hoveredBubble ? "pointer" : "grab";

  const wakeGraph = useCallback(() => {
    if (idlePauseTimerRef.current) clearTimeout(idlePauseTimerRef.current);
    idlePauseTimerRef.current = null;
    if (!libraryRunningRef.current && graphRef.current) {
      graphRef.current.resumeAnimation();
      libraryRunningRef.current = true;
    }
  }, []);

  const scheduleIdlePause = useCallback((delay = 70) => {
    if (idlePauseTimerRef.current) clearTimeout(idlePauseTimerRef.current);
    idlePauseTimerRef.current = setTimeout(() => {
      idlePauseTimerRef.current = null;
      if (motionFrameRef.current !== null || isPanningRef.current || (!introExpandedRef.current && !reducedMotionRef.current)) return;
      graphRef.current?.pauseAnimation();
      libraryRunningRef.current = false;
    }, delay);
  }, []);

  const animateFrame = useCallback((now: number) => {
    motionFrameRef.current = null;
    animationTimeRef.current = now;
    const frameSteps = Math.min(2, Math.max(0.5, (now - (lastFrameTimeRef.current ?? now - 16.67)) / 16.67));
    lastFrameTimeRef.current = now;
    let cameraActive = false;
    const targetCamera = targetCameraRef.current;
    const renderCamera = renderCameraRef.current;
    if (targetCamera && renderCamera) {
      const velocity = panVelocityRef.current;
      if (!isPanningRef.current && Math.hypot(velocity.x, velocity.y) >= 0.15) {
        const { width, height } = viewportSizeRef.current;
        const next = clampCamera(targetCamera.x - velocity.x * frameSteps / targetCamera.zoom,
          targetCamera.y - velocity.y * frameSteps / targetCamera.zoom, targetCamera.zoom, width, height, worldBoundsRef.current);
        if (Math.abs(next.x - targetCamera.x) < 0.001) velocity.x = 0;
        if (Math.abs(next.y - targetCamera.y) < 0.001) velocity.y = 0;
        targetCamera.x = next.x; targetCamera.y = next.y;
        const friction = Math.pow(0.88, frameSteps);
        velocity.x *= friction; velocity.y *= friction;
        if (Math.hypot(velocity.x, velocity.y) < 0.15) velocity.x = velocity.y = 0;
      }
      const easing = reducedMotionRef.current ? 1 : 1 - Math.pow(0.72, frameSteps);
      renderCamera.x = interpolate(renderCamera.x, targetCamera.x, easing);
      renderCamera.y = interpolate(renderCamera.y, targetCamera.y, easing);
      renderCamera.zoom = interpolate(renderCamera.zoom, targetCamera.zoom, easing);
      const viewport = viewportSizeRef.current;
      const minimumZoom = minimumWorldZoom(viewport.width, viewport.height, worldBoundsRef.current);
      renderCamera.zoom = Math.max(minimumZoom, Math.min(Math.max(2.5, minimumZoom), renderCamera.zoom));
      const boundedRender = clampCamera(renderCamera.x, renderCamera.y, renderCamera.zoom,
        viewport.width, viewport.height, worldBoundsRef.current);
      renderCamera.x = boundedRender.x; renderCamera.y = boundedRender.y;
      const distance = Math.hypot(renderCamera.x - targetCamera.x, renderCamera.y - targetCamera.y);
      const zoomDistance = Math.abs(renderCamera.zoom - targetCamera.zoom);
      if (distance < 0.05 && zoomDistance < 0.0001) Object.assign(renderCamera, targetCamera);
      cameraActive = distance >= 0.05 || zoomDistance >= 0.0001 || Math.hypot(velocity.x, velocity.y) >= 0.15;
      const graph = graphRef.current;
      const applied = lastAppliedCameraRef.current;
      if (graph && (!applied || Math.abs(applied.x - renderCamera.x) > 0.001 || Math.abs(applied.y - renderCamera.y) > 0.001 || Math.abs(applied.zoom - renderCamera.zoom) > 0.00001)) {
        correctingCameraRef.current = true;
        try { graph.zoom(renderCamera.zoom, 0); graph.centerAt(renderCamera.x, renderCamera.y, 0); }
        finally { correctingCameraRef.current = false; }
        lastAppliedCameraRef.current = { ...renderCamera };
      }
      if (cameraActive) cameraMotionEndRef.current = now + 70;
    }
    let completedNode = false;
    for (const [id, motion] of nodeMotionsRef.current) {
      const progress = Math.max(0, Math.min(1, (now - motion.start) / motion.duration));
      const eased = easeOutCubic(progress);
      motion.node.x = motion.node.fx = interpolate(motion.x, motion.targetX, eased);
      motion.node.y = motion.node.fy = interpolate(motion.y, motion.targetY, eased);
      motion.node.renderScale = interpolate(motion.scale, motion.targetScale, eased);
      motion.node.renderAlpha = interpolate(motion.alpha, motion.targetAlpha, eased);
      if (progress >= 1) {
        motion.node.x = motion.node.fx = motion.targetX;
        motion.node.y = motion.node.fy = motion.targetY;
        motion.node.renderScale = motion.targetScale;
        motion.node.renderAlpha = motion.targetAlpha;
        nodeMotionsRef.current.delete(id);
        completedNode = true;
      }
    }
    const activeRings: RingMotion[] = [];
    for (const motion of ringMotionsRef.current) {
      const progress = Math.max(0, Math.min(1, (now - motion.start) / 160));
      motion.node.hoverRing = interpolate(motion.from, motion.to, easeOutCubic(progress));
      if (progress < 1) activeRings.push(motion);
    }
    ringMotionsRef.current = activeRings;
    if (nodeMotionsRef.current.size || completedNode) graphRef.current?.resumeAnimation();
    const introActive = !introExpandedRef.current && !reducedMotionRef.current;
    if (introActive || completedNode || nodeMotionsRef.current.size || activeRings.length || cameraActive || now < cameraMotionEndRef.current) {
      motionFrameRef.current = requestAnimationFrame(animateFrame);
    } else scheduleIdlePause();
  }, [scheduleIdlePause]);

  const requestMotionFrame = useCallback(() => {
    wakeGraph();
    if (motionFrameRef.current === null) motionFrameRef.current = requestAnimationFrame(animateFrame);
  }, [animateFrame, wakeGraph]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(container);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    containerRef.current?.querySelector("canvas")?.style.setProperty("cursor", cursor, "important");
  }, [cursor, size.width]);

  useEffect(() => {
    for (const { data } of layout.nodes) {
      for (const url of [data.avatarUrl, ...(data.links ?? []).map((link) => link.avatarUrl)]) {
        if (!url || attemptedAvatarUrlsRef.current.has(url)) continue;
        attemptedAvatarUrlsRef.current.add(url);
        const image = new Image();
        image.onload = () => { avatarCacheRef.current.set(url, image); requestMotionFrame(); };
        image.onerror = () => avatarCacheRef.current.delete(url);
        image.src = url;
      }
    }
  }, [layout, requestMotionFrame]);

  useEffect(() => {
    for (const { data } of layout.nodes) {
      if (data.avatarUrl) continue;
      const name = resolveNodeIcon(data.icon);
      if (!name) continue;
      const color = nodeIconColor(nodeFillColor(data.color), data.iconColor);
      const key = `${name}:${color}`;
      if (attemptedIconsRef.current.has(key)) continue;
      attemptedIconsRef.current.add(key);
      void dynamicIconImports[name]().then(({ default: Icon }) => {
        const svg = renderToStaticMarkup(createElement(Icon, { color, size: 24, xmlns: "http://www.w3.org/2000/svg" }));
        const image = new Image();
        image.onload = () => { iconCacheRef.current.set(key, image); requestMotionFrame(); };
        image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      }).catch(() => { /* An unavailable icon leaves a clean colored circle. */ });
    }
  }, [layout, requestMotionFrame]);

  useEffect(() => {
    reducedMotionRef.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    requestMotionFrame();
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
      if (orbitExitTimerRef.current) clearTimeout(orbitExitTimerRef.current);
      if (idlePauseTimerRef.current) clearTimeout(idlePauseTimerRef.current);
      if (motionFrameRef.current !== null) {
        cancelAnimationFrame(motionFrameRef.current);
        motionFrameRef.current = null;
      }
    };
  }, [requestMotionFrame]);
  useEffect(() => {
    const cancelPan = () => {
      const pointer = panPointerRef.current;
      const container = containerRef.current;
      if (pointer && container?.hasPointerCapture(pointer.id)) {
        try { container.releasePointerCapture(pointer.id); } catch { /* Capture may already be gone. */ }
      }
      panPointerRef.current = null;
      panVelocityRef.current = { x: 0, y: 0 };
      isPanningRef.current = false;
      setIsPanning(false);
      hoveredIdRef.current = null;
      hoveredBubbleRef.current = false;
      setHoveredId(null);
      setHoveredBubble(false);
    };
    window.addEventListener("blur", cancelPan);
    return () => window.removeEventListener("blur", cancelPan);
  }, []);

  useEffect(() => {
    const expanded = expandedIds.has("root");
    if (expanded === introExpandedRef.current) return;
    introExpandedRef.current = expanded;
    requestMotionFrame();
  }, [expandedIds, requestMotionFrame]);

  useEffect(() => {
    if (!size.width || !size.height || !layout.nodes.length) return;
    const frame = requestAnimationFrame(() => {
      const current = initializedRef.current && !focusRequest ? targetCameraRef.current ?? undefined : undefined;
      const fit = viewportFit(layout, size.width, size.height, focusRequest?.id ?? null, current);
      panVelocityRef.current = { x: 0, y: 0 };
      targetCameraRef.current = fit;
      if (!initializedRef.current || reducedMotionRef.current) renderCameraRef.current = { ...fit };
      cameraMotionEndRef.current = performance.now() + (initializedRef.current ? 360 : 20);
      requestMotionFrame();
      initializedRef.current = true;
    });
    return () => cancelAnimationFrame(frame);
  }, [layout, size.width, size.height, focusRequest, requestMotionFrame]);

  useEffect(() => { requestMotionFrame(); }, [language, requestMotionFrame]);
  useEffect(() => {
    graphRef.current?.resumeAnimation();
    libraryRunningRef.current = true;
    requestMotionFrame();
  }, [highlightedNodeIds, highlightedEdgeKeys, requestMotionFrame]);

  function isHighlightedEdge(link: CanvasLink): boolean {
    if (link.orbit) return false;
    const source = typeof link.source === "string" ? link.source : link.source.id;
    const target = typeof link.target === "string" ? link.target : link.target.id;
    return highlightedEdgeKeys.has(`${source}:${target}`);
  }

  const graphData = useMemo(() => {
    const previous = renderedNodesRef.current;
    const nextById = new Map<string, CanvasNode>();
    const siblingCount = new Map<string, number>();
    const siblingOrder = new Map<string, number>();
    for (const link of layout.links) {
      siblingOrder.set(link.target, siblingCount.get(link.source) ?? 0);
      siblingCount.set(link.source, (siblingCount.get(link.source) ?? 0) + 1);
    }
    const nodes: CanvasNode[] = layout.nodes.map((node) => {
      const prior = previous.get(node.id);
      const parent = node.parentId ? nextById.get(node.parentId) : null;
      const isNew = !prior && Boolean(node.parentId);
      const x = prior?.x ?? (isNew ? parent?.targetX ?? 0 : node.x);
      const y = prior?.y ?? (isNew ? parent?.targetY ?? 0 : node.y);
      const canvasNode: CanvasNode = {
        id: node.id, kind: visualNodeKind(node.data.kind), item: node.data,
        hiddenChildren: Boolean(node.data.children?.length && !expandedIds.has(node.id)),
        x, y, fx: x, fy: y, targetX: node.x, targetY: node.y,
        renderScale: Math.max(0.25, prior?.renderScale ?? (isNew ? 0.25 : 1)),
        renderAlpha: Math.max(0.15, prior?.renderAlpha ?? (isNew ? 0.15 : 1)),
        targetScale: 1, targetAlpha: 1, hoverRing: prior?.hoverRing ?? 1,
        sproutOrder: siblingOrder.get(node.id) ?? 0, isNew,
      };
      nextById.set(node.id, canvasNode);
      return canvasNode;
    });
    const links: CanvasLink[] = layout.links.map((link) => ({ source: link.source, target: link.target }));
    const orbitParent = layout.nodes.find((node) => node.id === orbitNodeId);
    if (orbitParent) {
      const actions = actionsForNode(orbitParent.data, editMode);
      const fan = actions.filter(({ action }) => action.type !== "add" && action.type !== "delete");
      const authoring = actions.filter(({ action }) => action.type === "add" || action.type === "delete");
      const { stepAngle, fanDistance, authoringDistance } = orbitGeometry(visualNodeKind(orbitParent.data.kind), fan.length);
      const parent = nodes.find((node) => node.id === orbitParent.id)!;
      const addBubble = ({ id, action }: (typeof actions)[number], angle: number, distance: number, order: number) => {
        const targetX = orbitClosing ? parent.targetX : parent.targetX + Math.cos(angle) * distance;
        const targetY = orbitClosing ? parent.targetY : parent.targetY + Math.sin(angle) * distance;
        const bubbleId = `orbit:${orbitParent.id}:${id}`;
        const prior = previous.get(bubbleId);
        const x = prior?.x ?? parent.x, y = prior?.y ?? parent.y;
        nodes.push({ id: bubbleId, kind: "action", action, hiddenChildren: false, x, y, fx: x, fy: y,
          targetX, targetY, renderScale: prior?.renderScale ?? 0, renderAlpha: prior?.renderAlpha ?? 0,
          targetScale: orbitClosing ? 0 : 1, targetAlpha: orbitClosing ? 0 : 1,
          hoverRing: 1, sproutOrder: order, isNew: !prior });
        links.push({ source: orbitParent.id, target: bubbleId, orbit: true });
      };
      fan.forEach((entry, index) => {
        const tier = Math.ceil(index / 2);
        const side = index % 2 === 1 ? 1 : -1;
        addBubble(entry, -Math.PI / 2 + tier * side * stepAngle, fanDistance, index);
      });
      authoring.forEach((entry, index) => {
        // Keep edit actions off the top axis, where the root's first child sits.
        const angle = authoring.length === 1 ? Math.PI / 4 : index === 0 ? Math.PI / 4 : 3 * Math.PI / 4;
        addBubble(entry, angle, authoringDistance, fan.length + index);
      });
    }
    return { nodes, links };
  }, [layout, expandedIds, orbitNodeId, orbitClosing, editMode]);

  useEffect(() => {
    const now = performance.now();
    renderedNodesRef.current = new Map(graphData.nodes.map((node) => [node.id, node]));
    const nextMotions = new Map<string, NodeMotion>();
    for (const node of graphData.nodes) {
      const existing = nodeMotionsRef.current.get(node.id);
      const sameTarget = existing && Math.abs(existing.targetX - node.targetX) < 0.01 &&
        Math.abs(existing.targetY - node.targetY) < 0.01 && existing.targetScale === node.targetScale && existing.targetAlpha === node.targetAlpha;
      const motion: NodeMotion = sameTarget ? { ...existing, node } : {
        node, x: node.x, y: node.y, scale: node.renderScale, alpha: node.renderAlpha,
        targetX: node.targetX, targetY: node.targetY, targetScale: node.targetScale, targetAlpha: node.targetAlpha,
        start: now + (node.isNew && !orbitClosing ? node.sproutOrder * (node.kind === "action" ? 25 : 30) : 0),
        duration: node.kind === "action" ? 180 : node.isNew ? 380 : 320,
      };
      const complete = reducedMotionRef.current || now >= motion.start + motion.duration;
      const stationary = !existing && Math.abs(node.x - node.targetX) < 0.01 && Math.abs(node.y - node.targetY) < 0.01 &&
        Math.abs(node.renderScale - node.targetScale) < 0.01 && Math.abs(node.renderAlpha - node.targetAlpha) < 0.01;
      if (complete || stationary) {
        node.x = node.fx = node.targetX; node.y = node.fy = node.targetY;
        node.renderScale = node.targetScale; node.renderAlpha = node.targetAlpha;
      } else nextMotions.set(node.id, motion);
    }
    nodeMotionsRef.current = nextMotions;
    graphRef.current?.resumeAnimation();
    libraryRunningRef.current = true;
    lastAppliedCameraRef.current = null;
    requestMotionFrame();
  }, [graphData, orbitClosing, requestMotionFrame]);

  useEffect(() => {
    const now = performance.now();
    ringMotionsRef.current = reducedMotionRef.current ? [] : graphData.nodes.filter((node) =>
      node.kind !== "action" && Math.abs(node.hoverRing - (node.id === hoveredId ? 1.08 : 1)) > 0.001,
    ).map((node) => ({ node, from: node.hoverRing, to: node.id === hoveredId ? 1.08 : 1, start: now }));
    if (reducedMotionRef.current) for (const node of graphData.nodes) node.hoverRing = node.id === hoveredId ? 1.08 : 1;
    if (ringMotionsRef.current.length) requestMotionFrame();
  }, [graphData, hoveredId, requestMotionFrame]);

  function cancelClose() {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = null;
    if (orbitExitTimerRef.current) {
      clearTimeout(orbitExitTimerRef.current);
      orbitExitTimerRef.current = null;
      setOrbitClosing(false);
    }
  }
  function scheduleClose() {
    if (!closeTimerRef.current) closeTimerRef.current = setTimeout(() => {
      if (!withinOrbitRef.current) {
        setOrbitClosing(true);
        orbitExitTimerRef.current = setTimeout(() => {
          setOrbitNodeId(null);
          setOrbitClosing(false);
          orbitExitTimerRef.current = null;
        }, reducedMotionRef.current ? 0 : 180);
      }
      closeTimerRef.current = null;
    }, 200);
  }
  function hitTestPointer(clientX: number, clientY: number): CanvasNode | null {
    const graph = graphRef.current;
    const container = containerRef.current;
    if (!graph || !container) return null;
    const rect = container.getBoundingClientRect();
    const zoom = graph.zoom() ?? 1;
    let closest: CanvasNode | null = null;
    let closestDistance = Infinity;
    for (const node of renderedNodesRef.current.values()) {
      if (node.renderAlpha < 0.15) continue;
      const point = graph.graph2ScreenCoords(node.x, node.y);
      const distance = Math.hypot(point.x - (clientX - rect.left), point.y - (clientY - rect.top));
      const radius = (radii[node.kind] + 9) * node.renderScale * zoom;
      if (distance <= radius && distance < closestDistance) {
        closest = node;
        closestDistance = distance;
      }
    }
    return closest;
  }
  function isInsideOrbitSafeZone(clientX: number, clientY: number, parentId: string): boolean {
    const graph = graphRef.current;
    const container = containerRef.current;
    const parent = renderedNodesRef.current.get(parentId);
    if (!graph || !container || !parent?.item) return false;
    const actions = actionsForNode(parent.item, editMode);
    if (!actions.length) return false;
    const fanCount = actions.filter(({ action }) => action.type !== "add" && action.type !== "delete").length;
    const geometry = orbitGeometry(visualNodeKind(parent.item.kind), fanCount);
    const distance = editMode ? geometry.authoringDistance : geometry.fanDistance;
    const safeRadius = (distance + radii.action + 19) * graph.zoom() + 10;
    const center = graph.graph2ScreenCoords(parent.x, parent.y);
    const rect = container.getBoundingClientRect();
    return Number.isFinite(safeRadius) && Math.hypot(clientX - rect.left - center.x, clientY - rect.top - center.y) <= safeRadius;
  }
  function updatePointerHover(clientX: number, clientY: number) {
    const node = hitTestPointer(clientX, clientY);
    const heldId = orbitNodeId ?? hoveredIdRef.current;
    const holdingOrbit = Boolean(heldId && isInsideOrbitSafeZone(clientX, clientY, heldId));
    const bubble = node?.kind === "action" && (!holdingOrbit || node.action?.parentId === heldId);
    const id = holdingOrbit ? heldId : node?.kind === "action" ? node.action?.parentId ?? null : node?.id ?? null;
    if (id !== hoveredIdRef.current || bubble !== hoveredBubbleRef.current) {
      hoveredIdRef.current = id;
      hoveredBubbleRef.current = bubble;
      setHoveredId(id);
      setHoveredBubble(bubble);
      requestMotionFrame();
    }
    if (holdingOrbit || bubble) {
      withinOrbitRef.current = true;
      cancelClose();
      if (id && orbitNodeId !== id) setOrbitNodeId(id);
    }
    else if (node?.item) {
      withinOrbitRef.current = true;
      cancelClose();
      setOrbitNodeId(actionsForNode(node.item, editMode).length ? node.id : null);
    } else { withinOrbitRef.current = false; scheduleClose(); }
  }
  function startPan(event: React.PointerEvent<HTMLDivElement>) {
    const previous = panPointerRef.current;
    if (previous && event.currentTarget.hasPointerCapture(previous.id)) {
      try { event.currentTarget.releasePointerCapture(previous.id); } catch { /* Capture may already be gone. */ }
    }
    panPointerRef.current = null;
    isPanningRef.current = false;
    setIsPanning(false);
    panVelocityRef.current = { x: 0, y: 0 };
    wakeGraph();
    if (event.button !== 0) return;
    const startTarget = hitTestPointer(event.clientX, event.clientY);
    panPointerRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY, time: performance.now(), distance: 0, moved: false, startTarget };
    if (!startTarget) {
      if (!targetCameraRef.current) {
        const { width, height } = viewportSizeRef.current;
        if (width > 0 && height > 0) targetCameraRef.current = viewportFit(layout, width, height, null);
      }
      if (targetCameraRef.current) {
        renderCameraRef.current ??= { ...targetCameraRef.current };
        isPanningRef.current = true;
        setIsPanning(true);
      }
    }
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function movePan(event: React.PointerEvent<HTMLDivElement>) {
    const pointer = panPointerRef.current;
    if (!isPanningRef.current) {
      if (pointer?.id === event.pointerId) {
        pointer.distance += Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y);
        pointer.x = event.clientX;
        pointer.y = event.clientY;
        if (pointer.distance >= 5) pointer.moved = true;
      }
      updatePointerHover(event.clientX, event.clientY);
      return;
    }
    const camera = targetCameraRef.current;
    if (!pointer || pointer.id !== event.pointerId || !camera) return;
    const now = performance.now();
    const dx = event.clientX - pointer.x, dy = event.clientY - pointer.y;
    const elapsed = Math.max(8, now - pointer.time);
    pointer.x = event.clientX; pointer.y = event.clientY; pointer.time = now;
    if (!dx && !dy) return;
    pointer.distance += Math.hypot(dx, dy);
    if (pointer.distance < 5) return;
    pointer.moved = true;
    const bounded = clampCamera(camera.x - dx / camera.zoom, camera.y - dy / camera.zoom,
      camera.zoom, viewportSizeRef.current.width, viewportSizeRef.current.height, worldBoundsRef.current);
    camera.x = bounded.x; camera.y = bounded.y;
    const velocity = panVelocityRef.current;
    velocity.x = interpolate(velocity.x, dx * 16.67 / elapsed, 0.55);
    velocity.y = interpolate(velocity.y, dy * 16.67 / elapsed, 0.55);
    requestMotionFrame();
  }
  function endPan(event: React.PointerEvent<HTMLDivElement>, cancelled = false) {
    const pointer = panPointerRef.current;
    if (pointer) {
      pointer.distance += Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y);
      if (pointer.distance >= 5) pointer.moved = true;
    }
    const container = event.currentTarget;
    const capturedId = pointer?.id ?? event.pointerId;
    if (container.hasPointerCapture(capturedId)) {
      try { container.releasePointerCapture(capturedId); } catch { /* Capture may already be gone. */ }
    }
    panPointerRef.current = null;
    isPanningRef.current = false;
    setIsPanning(false);
    if (cancelled || !pointer?.moved || reducedMotionRef.current) panVelocityRef.current = { x: 0, y: 0 };
    if (cancelled) {
      hoveredIdRef.current = null; hoveredBubbleRef.current = false;
      setHoveredId(null); setHoveredBubble(false);
    } else updatePointerHover(event.clientX, event.clientY);
    if (!cancelled && pointer && pointer.distance < 5) {
      const target = pointer.startTarget ?? hitTestPointer(event.clientX, event.clientY);
      if (target?.kind === "action") {
        if (target.action) activateAction(target.action);
      } else if (target) {
        onNode(target.id);
      } else {
        const movingTarget = movingPointerTargetRef.current;
        if (movingTarget && performance.now() - movingTarget.time <= 220 && Math.hypot(event.clientX - movingTarget.x, event.clientY - movingTarget.y) <= 8) onNode(movingTarget.id);
        else {
          withinOrbitRef.current = false;
          setOrbitNodeId(null);
          setOrbitClosing(false);
          onBackgroundClick();
        }
      }
    }
    requestMotionFrame();
  }
  function handlePointerMove(event: React.MouseEvent<HTMLDivElement>) {
    wakeGraph();
    scheduleIdlePause(140);
    const graph = graphRef.current;
    const container = containerRef.current;
    const now = performance.now();
    movingPointerTargetRef.current = null;
    if (graph && container) {
      const x = event.clientX - container.getBoundingClientRect().left;
      const y = event.clientY - container.getBoundingClientRect().top;
      const zoom = graph.zoom() ?? 1;
      let nearest: { id: string; distance: number } | null = null;
      for (const node of renderedNodesRef.current.values()) {
        if (node.kind === "action" || (!nodeMotionsRef.current.has(node.id) && now >= cameraMotionEndRef.current)) continue;
        const center = graph.graph2ScreenCoords(node.x, node.y);
        const distance = Math.hypot(center.x - x, center.y - y);
        if (distance <= Math.max(24, (radii[node.kind] + 9) * zoom) && (!nearest || distance < nearest.distance)) {
          nearest = { id: node.id, distance };
        }
      }
      if (nearest) movingPointerTargetRef.current = { id: nearest.id, x: event.clientX, y: event.clientY, time: now };
    }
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
    const fallbackColor = nodeFillColor(node.item?.color);
    const iconName = !node.item?.avatarUrl ? resolveNodeIcon(node.item?.icon) : null;
    const iconColor = iconName ? nodeIconColor(fallbackColor, node.item?.iconColor) : null;
    const icon = iconName && iconColor ? iconCacheRef.current.get(`${iconName}:${iconColor}`) : null;
    const color = node.kind === "action" ? node.action?.type === "delete" ? "#FDA4AF" : colors.action : avatar ? node.kind === "category" && node.id === "research" ? "#FBBF77" : colors[node.kind] : fallbackColor;
    const active = node.id === selectedId || node.id === hoveredId || node.id === activeBranchId;
    const introPulse = node.kind === "root" && !introExpandedRef.current && !reducedMotionRef.current
      ? (1 + Math.sin(animationTimeRef.current / 850)) / 2 : 0;
    const renderAlpha = Number.isFinite(node.renderAlpha) ? node.renderAlpha : 1;
    const renderScale = Number.isFinite(node.renderScale) ? node.renderScale : 1;
    const visibleScale = node.kind === "action" ? renderScale : Math.max(0.25, renderScale);
    ctx.save();
    try {
      ctx.globalAlpha *= node.kind === "action" ? renderAlpha : Math.max(0.15, renderAlpha);
      ctx.translate(x, y); ctx.scale(visibleScale, visibleScale); ctx.translate(-x, -y);
      if (active || node.kind === "root" || node.hoverRing > 1.001) {
        ctx.beginPath(); ctx.arc(x, y, (r + (node.kind === "root" ? 13 + introPulse * 5 : 10)) * node.hoverRing, 0, Math.PI * 2);
        ctx.fillStyle = `${color}19`; ctx.fill();
        ctx.strokeStyle = `${color}80`; ctx.lineWidth = node.kind === "root" ? 1.5 : 1; ctx.stroke();
      }
      if (highlightedNodeIds.has(node.id)) {
        ctx.save();
        try {
          ctx.beginPath(); ctx.arc(x, y, r + 8, 0, Math.PI * 2);
          ctx.strokeStyle = "#10b981"; ctx.lineWidth = 2.2;
          ctx.shadowColor = "#38bdf8"; ctx.shadowBlur = 12;
          ctx.stroke();
        } finally {
          ctx.restore();
        }
      }
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = node.kind === "action" || avatar ? node.kind === "root" ? "#21342C" : "#172831" : fallbackColor;
      ctx.shadowColor = color; ctx.shadowBlur = node.kind === "root" ? 18 + introPulse * 12 : active || node.hoverRing > 1.001 ? 12 * node.hoverRing : 4;
      ctx.fill(); ctx.shadowBlur = 0;
      ctx.strokeStyle = color; ctx.lineWidth = node.kind === "root" ? 3 : 2; ctx.stroke();

      if (node.kind === "action") {
        const actionAvatar = node.action?.avatarUrl ? avatarCacheRef.current.get(node.action.avatarUrl) : null;
        if (actionAvatar) {
          ctx.save();
          try {
            ctx.beginPath(); ctx.arc(x, y, r - 3, 0, Math.PI * 2); ctx.clip();
            ctx.drawImage(actionAvatar, x - r + 3, y - r + 3, (r - 3) * 2, (r - 3) * 2);
          } finally {
            ctx.restore();
          }
          return;
        }
        const icon = node.action?.icon.toLowerCase();
        const glyph = icon === "github" ? "GH" : icon === "email" ? "@" : icon === "linkedin" ? "in" : icon === "cv" ? "CV" : icon === "plus" ? "+" : icon === "delete" ? "×" : icon === "info" ? "i" : "↗";
        ctx.fillStyle = color; ctx.font = "700 11px Arial, sans-serif";
        ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(glyph, x, y);
        return;
      }
      if (avatar) {
        ctx.save();
        try {
          ctx.beginPath(); ctx.arc(x, y, r - 3, 0, Math.PI * 2); ctx.clip();
          ctx.drawImage(avatar, x - r + 3, y - r + 3, (r - 3) * 2, (r - 3) * 2);
        } finally {
          ctx.restore();
        }
      } else if (icon) {
        const size = Math.min(r * 1.2, 32);
        ctx.drawImage(icon, x - size / 2, y - size / 2, size, size);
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

      const label = t(node.item!.label, language).trim() || node.id;
      const fontSize = node.kind === "root" ? 14 : 12;
      ctx.font = `${node.kind === "root" ? 700 : 600} ${fontSize}px Arial, sans-serif`;
      ctx.textAlign = "center"; ctx.textBaseline = "top";
      ctx.fillStyle = node.kind === "root" ? "#EAF5D4" : "#D4E4E6";
      ctx.fillText(label, x, y + r + 10, 150);
    } finally {
      ctx.restore();
    }
  }

  return <div ref={containerRef} tabIndex={-1} className="radial-canvas w-screen h-screen overflow-hidden" style={{ cursor }} onMouseMove={handlePointerMove} onPointerDown={startPan} onPointerMove={movePan} onPointerUp={(event) => endPan(event)} onPointerCancel={(event) => endPan(event, true)} onWheel={() => { panVelocityRef.current = { x: 0, y: 0 }; wakeGraph(); scheduleIdlePause(140); }} onMouseLeave={() => { withinOrbitRef.current = false; hoveredIdRef.current = null; hoveredBubbleRef.current = false; setHoveredId(null); setHoveredBubble(false); scheduleClose(); requestMotionFrame(); }}>
    {size.width > 0 && <ForceGraph2D
      ref={graphRef}
      graphData={graphData}
      width={size.width}
      height={size.height}
      backgroundColor="rgba(0,0,0,0)"
      onRenderFramePre={(ctx) => {
        const cameraTransform = ctx.getTransform();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
        ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
        ctx.setTransform(cameraTransform);
      }}
      cooldownTicks={0}
      autoPauseRedraw={false}
      enableNodeDrag={false}
      enablePanInteraction={false}
      minZoom={minimumWorldZoom(size.width, size.height, layout.worldBounds)}
      maxZoom={Math.max(2.5, minimumWorldZoom(size.width, size.height, layout.worldBounds))}
      nodeCanvasObjectMode={() => "before"}
      nodeColor="rgba(0,0,0,0)"
      nodeVal={() => -1}
      nodeCanvasObject={(node, ctx) => drawNode(node as CanvasNode, ctx)}
      onRenderFramePost={(ctx) => {
        if (!selectedId) drawIntroCue(ctx, expandedIds.has("root"), reducedMotionRef.current ? 0 : 3 * Math.sin(animationTimeRef.current / 450));
      }}
      nodePointerAreaPaint={(node, paintColor, ctx) => { const item = node as CanvasNode; if (item.renderAlpha < 0.15) return; ctx.fillStyle = paintColor; ctx.beginPath(); ctx.arc(item.x ?? item.fx, item.y ?? item.fy, (radii[item.kind] + 9) * item.renderScale, 0, Math.PI * 2); ctx.fill(); }}
      nodeLabel={() => ""}
      linkColor={(link) => isHighlightedEdge(link as CanvasLink) ? "#10b981" : "rgba(148, 163, 184, 0.22)"}
      linkWidth={(link) => isHighlightedEdge(link as CanvasLink) ? 2.2 : 1.1}
      onZoom={({ k, x, y }) => {
        if (correctingCameraRef.current) return;
        if (!Number.isFinite(k) || k <= 0 || !Number.isFinite(x) || !Number.isFinite(y)) {
          lastAppliedCameraRef.current = null;
          requestMotionFrame();
          return;
        }
        const bounded = clampCamera(x, y, k, size.width, size.height, layout.worldBounds);
        renderCameraRef.current = { x, y, zoom: k };
        lastAppliedCameraRef.current = { x, y, zoom: k };
        targetCameraRef.current = { ...bounded, zoom: k };
        panVelocityRef.current = { x: 0, y: 0 };
        requestMotionFrame();
      }}
      onNodeRightClick={(raw, event) => { event.preventDefault(); const node = raw as CanvasNode; if (node.kind !== "action") onDetails(node.id); }}
    />}
  </div>;
}
