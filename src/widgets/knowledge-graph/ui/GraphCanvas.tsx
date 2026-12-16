"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ForceGraph2D, { type ForceGraphMethods } from "react-force-graph-2d";
import { nodeVisualBounds } from "@/entities/graph/lib/computeRadialLayout";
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

function minimumWorldZoom(width: number, height: number, world: WorldBounds): number {
  return Math.max(width / world.width, height / world.height);
}

function clampCamera(x: number, y: number, zoom: number, width: number, height: number, world: WorldBounds) {
  const clampAxis = (value: number, min: number, max: number) => min <= max
    ? Math.max(min, Math.min(max, value)) : (min + max) / 2;
  return {
    x: clampAxis(x, world.minX + width / (2 * zoom), world.maxX - width / (2 * zoom)),
    y: clampAxis(y, world.minY + height / (2 * zoom), world.maxY - height / (2 * zoom)),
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
  ctx.restore();
}

export default function GraphCanvas({ layout, expandedIds, language, selectedId, activeBranchId, focusRequest, editMode, highlightedNodeIds, highlightedEdgeKeys, onNode, onBackgroundClick, onDetails, onAddChild, onDeleteNode }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const graphRef = useRef<ForceGraphMethods | undefined>(undefined);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const orbitExitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cameraClampFrameRef = useRef<number | null>(null);
  const correctingCameraRef = useRef(false);
  const motionFrameRef = useRef<number | null>(null);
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
  const avatarCacheRef = useRef(new Map<string, HTMLImageElement>());
  const attemptedAvatarUrlsRef = useRef(new Set<string>());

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
      if (motionFrameRef.current !== null || (!introExpandedRef.current && !reducedMotionRef.current)) return;
      graphRef.current?.pauseAnimation();
      libraryRunningRef.current = false;
    }, delay);
  }, []);

  const animateFrame = useCallback((now: number) => {
    motionFrameRef.current = null;
    animationTimeRef.current = now;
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
    const introActive = !introExpandedRef.current && !reducedMotionRef.current;
    if (introActive || completedNode || nodeMotionsRef.current.size || activeRings.length || now < cameraMotionEndRef.current) {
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
  useEffect(() => () => {
    if (cameraClampFrameRef.current !== null) {
      cancelAnimationFrame(cameraClampFrameRef.current);
      cameraClampFrameRef.current = null;
    }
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
      const currentCenter = graphRef.current?.centerAt();
      const currentZoom = graphRef.current?.zoom();
      const current = initializedRef.current && !focusRequest && currentCenter && currentZoom
        ? { ...currentCenter, zoom: currentZoom } : undefined;
      const fit = viewportFit(layout, size.width, size.height, focusRequest?.id ?? null, current);
      const duration = initializedRef.current ? 360 : 0;
      graphRef.current?.zoom(fit.zoom, duration);
      graphRef.current?.centerAt(fit.x, fit.y, duration);
      cameraMotionEndRef.current = performance.now() + duration + 20;
      requestMotionFrame();
      initializedRef.current = true;
    });
    return () => cancelAnimationFrame(frame);
  }, [layout, size.width, size.height, focusRequest, requestMotionFrame]);

  useEffect(() => { requestMotionFrame(); }, [language, requestMotionFrame]);
  useEffect(() => { requestMotionFrame(); }, [highlightedNodeIds, highlightedEdgeKeys, requestMotionFrame]);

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
        id: node.id, kind: node.data.kind, item: node.data,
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
      const { stepAngle, fanDistance, authoringDistance } = orbitGeometry(orbitParent.data.kind, fan.length);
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
    if (!orbitNodeId || !graphRef.current || !containerRef.current) return;
    const parent = layout.nodes.find((node) => node.id === orbitNodeId);
    if (!parent) return;
    const renderedParent = renderedNodesRef.current.get(parent.id);
    const center = graphRef.current.graph2ScreenCoords(renderedParent?.x ?? parent.x, renderedParent?.y ?? parent.y);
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
    const introPulse = node.kind === "root" && !introExpandedRef.current && !reducedMotionRef.current
      ? (1 + Math.sin(animationTimeRef.current / 850)) / 2 : 0;
    const renderAlpha = Number.isFinite(node.renderAlpha) ? node.renderAlpha : 1;
    const renderScale = Number.isFinite(node.renderScale) ? node.renderScale : 1;
    const visibleScale = node.kind === "action" ? renderScale : Math.max(0.25, renderScale);
    ctx.save();
    ctx.globalAlpha *= node.kind === "action" ? renderAlpha : Math.max(0.15, renderAlpha);
    ctx.translate(x, y); ctx.scale(visibleScale, visibleScale); ctx.translate(-x, -y);
    if (active || node.kind === "root" || node.hoverRing > 1.001) {
      ctx.beginPath(); ctx.arc(x, y, (r + (node.kind === "root" ? 13 + introPulse * 5 : 10)) * node.hoverRing, 0, Math.PI * 2);
      ctx.fillStyle = `${color}19`; ctx.fill();
      ctx.strokeStyle = `${color}80`; ctx.lineWidth = node.kind === "root" ? 1.5 : 1; ctx.stroke();
    }
    if (highlightedNodeIds.has(node.id)) {
      ctx.save();
      ctx.beginPath(); ctx.arc(x, y, r + 8, 0, Math.PI * 2);
      ctx.strokeStyle = "#10b981"; ctx.lineWidth = 2.2;
      ctx.shadowColor = "#38bdf8"; ctx.shadowBlur = 12;
      ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = node.kind === "action" || avatar ? node.kind === "root" ? "#21342C" : "#172831" : fallbackColor;
    ctx.shadowColor = color; ctx.shadowBlur = node.kind === "root" ? 18 + introPulse * 12 : active || node.hoverRing > 1.001 ? 12 * node.hoverRing : 4;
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

  return <div ref={containerRef} tabIndex={-1} className="radial-canvas w-screen h-screen overflow-hidden" onMouseMove={handlePointerMove} onPointerDown={wakeGraph} onWheel={() => { wakeGraph(); scheduleIdlePause(140); }} onMouseLeave={() => { withinOrbitRef.current = false; setHoveredId(null); scheduleClose(); }}>
    {size.width > 0 && <ForceGraph2D
      ref={graphRef}
      graphData={graphData}
      width={size.width}
      height={size.height}
      backgroundColor="rgba(0,0,0,0)"
      cooldownTicks={0}
      autoPauseRedraw={false}
      enableNodeDrag={false}
      minZoom={minimumWorldZoom(size.width, size.height, layout.worldBounds)}
      maxZoom={Math.max(2.5, minimumWorldZoom(size.width, size.height, layout.worldBounds))}
      nodeCanvasObjectMode={() => "replace"}
      nodeCanvasObject={(node, ctx) => drawNode(node as CanvasNode, ctx)}
      onRenderFramePost={(ctx) => {
        if (!selectedId && !editMode) drawIntroCue(ctx, expandedIds.has("root"), reducedMotionRef.current ? 0 : 3 * Math.sin(animationTimeRef.current / 450));
      }}
      nodePointerAreaPaint={(node, paintColor, ctx) => { const item = node as CanvasNode; if (item.renderAlpha < 0.15) return; ctx.fillStyle = paintColor; ctx.beginPath(); ctx.arc(item.x ?? item.fx, item.y ?? item.fy, (radii[item.kind] + 9) * item.renderScale, 0, Math.PI * 2); ctx.fill(); }}
      nodeLabel={() => ""}
      linkColor={(link) => isHighlightedEdge(link as CanvasLink) ? "#10b981" : "rgba(148, 163, 184, 0.22)"}
      linkWidth={(link) => isHighlightedEdge(link as CanvasLink) ? 2.2 : 1.1}
      onZoom={({ k, x, y }) => {
        if (correctingCameraRef.current) return;
        const bounded = clampCamera(x, y, k, size.width, size.height, layout.worldBounds);
        if (Math.abs(x - bounded.x) <= 0.1 && Math.abs(y - bounded.y) <= 0.1) return;
        if (cameraClampFrameRef.current !== null) return;
        cameraClampFrameRef.current = requestAnimationFrame(() => {
          cameraClampFrameRef.current = null;
          const graph = graphRef.current;
          const center = graph?.centerAt();
          const zoom = graph?.zoom();
          if (!graph || !center || !zoom) return;
          const next = clampCamera(center.x, center.y, zoom, size.width, size.height, layout.worldBounds);
          if (Math.abs(center.x - next.x) <= 0.1 && Math.abs(center.y - next.y) <= 0.1) return;
          correctingCameraRef.current = true;
          try { graph.centerAt(next.x, next.y, 0); }
          finally { correctingCameraRef.current = false; }
        });
      }}
      onNodeHover={(raw) => { const node = raw as CanvasNode | null; setHoveredId(node?.kind === "action" ? node.action?.parentId ?? null : node?.id ?? null); if (node?.kind === "action") { withinOrbitRef.current = true; cancelClose(); } else if (node) { withinOrbitRef.current = true; cancelClose(); setOrbitNodeId(node.item && actionsForNode(node.item, editMode).length ? node.id : null); } else scheduleClose(); }}
      onNodeClick={(raw) => { const node = raw as CanvasNode; if (node.kind === "action") { if (node.action) activateAction(node.action); return; } onNode(node.id); }}
      onNodeRightClick={(raw, event) => { event.preventDefault(); const node = raw as CanvasNode; if (node.kind !== "action") onDetails(node.id); }}
      onBackgroundClick={(event) => {
        const target = movingPointerTargetRef.current;
        if (target && performance.now() - target.time <= 220 && Math.hypot(event.clientX - target.x, event.clientY - target.y) <= 8) {
          onNode(target.id);
          return;
        }
        withinOrbitRef.current = false; setOrbitNodeId(null); setOrbitClosing(false);
        onBackgroundClick();
      }}
    />}
  </div>;
}
