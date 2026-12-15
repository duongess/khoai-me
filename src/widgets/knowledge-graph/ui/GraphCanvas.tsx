"use client";

import { useEffect, useRef } from "react";
import type { GraphData, GraphNode, GraphNodeKind } from "@/entities/graph/model/types";
import { nodeColors } from "@/shared/config/theme";

interface Point { x: number; y: number; vx: number; vy: number; node: GraphNode }
interface Camera { x: number; y: number; zoom: number }
interface Props {
  data: GraphData;
  selectedId: string | null;
  matchingIds: Set<string>;
  isFiltering: boolean;
  onSelect: (id: string | null) => void;
}

const radius: Record<GraphNodeKind, number> = { root: 32, project: 22, tech: 11, note: 13 };

export default function GraphCanvas({ data, selectedId, matchingIds, isFiltering, onSelect }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawRef = useRef<() => void>(() => {});
  const focusRef = useRef<(id: string) => void>(() => {});
  const propsRef = useRef({ selectedId, matchingIds, isFiltering, onSelect });
  propsRef.current = { selectedId, matchingIds, isFiltering, onSelect };

  useEffect(() => { drawRef.current(); }, [selectedId, matchingIds, isFiltering]);
  useEffect(() => { if (selectedId) focusRef.current(selectedId); }, [selectedId]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const context = ctx;
    let width = 1;
    let height = 1;
    let frame = 0;
    let tick = 0;
    let hovered: string | null = null;
    let drag: { id: string | null; x: number; y: number; moved: boolean } | null = null;
    const camera: Camera = { x: 0, y: 0, zoom: 1 };
    const projects = data.nodes.filter((node) => node.kind === "project");
    const points: Point[] = data.nodes.map((node, index) => {
      if (node.kind === "root") return { x: 0, y: 0, vx: 0, vy: 0, node };
      if (node.kind === "project") {
        const angle = (projects.findIndex((p) => p.id === node.id) / Math.max(projects.length, 1)) * Math.PI * 2 - Math.PI / 2;
        return { x: Math.cos(angle) * 210, y: Math.sin(angle) * 175, vx: 0, vy: 0, node };
      }
      const angle = (index / data.nodes.length) * Math.PI * 2;
      return { x: Math.cos(angle) * 350, y: Math.sin(angle) * 270, vx: 0, vy: 0, node };
    });
    const byId = new Map(points.map((point) => [point.node.id, point]));
    const neighbors = new Map<string, Set<string>>();
    for (const edge of data.edges) {
      if (!neighbors.has(edge.source)) neighbors.set(edge.source, new Set());
      if (!neighbors.has(edge.target)) neighbors.set(edge.target, new Set());
      neighbors.get(edge.source)?.add(edge.target);
      neighbors.get(edge.target)?.add(edge.source);
    }

    function screen(point: Point) {
      return { x: width / 2 + camera.x + point.x * camera.zoom, y: height / 2 + camera.y + point.y * camera.zoom };
    }
    function world(x: number, y: number) {
      return { x: (x - width / 2 - camera.x) / camera.zoom, y: (y - height / 2 - camera.y) / camera.zoom };
    }
    function hit(x: number, y: number) {
      for (let i = points.length - 1; i >= 0; i--) {
        const point = points[i];
        const p = screen(point);
        if (Math.hypot(p.x - x, p.y - y) < Math.max(radius[point.node.kind] * camera.zoom, 13) + 7) return point;
      }
      return null;
    }
    function draw() {
      const ratio = window.devicePixelRatio || 1;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, width, height);
      const { selectedId: selected, matchingIds: matches, isFiltering: filtering } = propsRef.current;
      const active = hovered || selected;
      const connected = active ? neighbors.get(active) : null;

      context.fillStyle = "rgba(139, 169, 184, 0.12)";
      const step = 32 * camera.zoom;
      if (step > 12) {
        const offsetX = ((width / 2 + camera.x) % step + step) % step;
        const offsetY = ((height / 2 + camera.y) % step + step) % step;
        for (let x = offsetX; x < width; x += step) for (let y = offsetY; y < height; y += step) {
          context.beginPath(); context.arc(x, y, 1, 0, Math.PI * 2); context.fill();
        }
      }

      for (const edge of data.edges) {
        const a = byId.get(edge.source);
        const b = byId.get(edge.target);
        if (!a || !b) continue;
        const p = screen(a), q = screen(b);
        const highlighted = active && (edge.source === active || edge.target === active);
        const dimmed = filtering && !matches.has(edge.source) && !matches.has(edge.target);
        context.beginPath(); context.moveTo(p.x, p.y); context.lineTo(q.x, q.y);
        context.strokeStyle = highlighted ? "rgba(210,249,153,.68)" : dimmed ? "rgba(98,124,142,.07)" : "rgba(125,155,175,.23)";
        context.lineWidth = highlighted ? 1.7 : 1;
        context.stroke();
      }

      for (const point of points) {
        const p = screen(point);
        const node = point.node;
        const r = radius[node.kind] * camera.zoom;
        const relevant = !filtering || matches.has(node.id) || node.kind === "root";
        const near = !active || node.id === active || connected?.has(node.id);
        const opacity = relevant && near ? 1 : 0.2;
        const color = nodeColors[node.kind];
        context.globalAlpha = opacity;
        if (node.id === active || node.id === selected) {
          context.beginPath(); context.arc(p.x, p.y, r + 12, 0, Math.PI * 2);
          context.fillStyle = color + "18"; context.fill();
          context.strokeStyle = color + "55"; context.lineWidth = 1; context.stroke();
        }
        context.beginPath(); context.arc(p.x, p.y, r, 0, Math.PI * 2);
        context.fillStyle = node.kind === "root" ? color : "#152836";
        context.fill();
        context.lineWidth = node.kind === "tech" ? 1.5 : 2;
        context.strokeStyle = color;
        context.stroke();
        if (node.kind === "root") {
          context.fillStyle = "#14231a";
          context.font = "700 22px Arial, sans-serif";
          context.textAlign = "center";
          context.textBaseline = "middle";
          context.fillText(node.profile?.initials || "D.", p.x, p.y + 1);
        } else if (node.kind === "project") {
          context.fillStyle = color;
          context.font = "700 15px Arial, sans-serif";
          context.textAlign = "center";
          context.textBaseline = "middle";
          context.fillText(node.label.slice(0, 1).toUpperCase(), p.x, p.y + 1);
        } else {
          context.beginPath(); context.arc(p.x, p.y, Math.max(2, 3 * camera.zoom), 0, Math.PI * 2);
          context.fillStyle = color; context.fill();
        }
        if (camera.zoom > .53 || node.kind !== "tech") {
          context.font = `${node.kind === "root" ? 700 : 600} ${node.kind === "tech" ? 11 : 13}px Arial, sans-serif`;
          context.textAlign = "center";
          context.textBaseline = "top";
          context.fillStyle = node.kind === "root" ? "#ecf7ee" : "#d6e5ed";
          context.fillText(node.label, p.x, p.y + r + 9);
        }
        context.globalAlpha = 1;
      }
    }
    drawRef.current = draw;
    focusRef.current = (id: string) => {
      const target = byId.get(id);
      if (!target) return;
      const startX = camera.x, startY = camera.y;
      const endX = -target.x * camera.zoom, endY = -target.y * camera.zoom;
      const started = performance.now();
      function animate(now: number) {
        const progress = Math.min((now - started) / 520, 1);
        const ease = 1 - Math.pow(1 - progress, 3);
        camera.x = startX + (endX - startX) * ease;
        camera.y = startY + (endY - startY) * ease;
        draw();
        if (progress < 1) requestAnimationFrame(animate);
      }
      requestAnimationFrame(animate);
    };
    if (propsRef.current.selectedId) focusRef.current(propsRef.current.selectedId);

    function simulate() {
      if (tick++ >= 115) return;
      for (let i = 0; i < points.length; i++) {
        const a = points[i];
        for (let j = i + 1; j < points.length; j++) {
          const b = points[j];
          const dx = b.x - a.x, dy = b.y - a.y;
          const distance = Math.max(Math.hypot(dx, dy), 1);
          const force = 650 / (distance * distance);
          a.vx -= dx / distance * force; a.vy -= dy / distance * force;
          b.vx += dx / distance * force; b.vy += dy / distance * force;
        }
      }
      for (const edge of data.edges) {
        const a = byId.get(edge.source), b = byId.get(edge.target);
        if (!a || !b) continue;
        const dx = b.x - a.x, dy = b.y - a.y;
        const distance = Math.max(Math.hypot(dx, dy), 1);
        const ideal = a.node.kind === "root" ? 205 : 125;
        const force = (distance - ideal) * .0018;
        a.vx += dx / distance * force; a.vy += dy / distance * force;
        b.vx -= dx / distance * force; b.vy -= dy / distance * force;
      }
      for (const point of points) {
        point.vx -= point.x * .00018; point.vy -= point.y * .00018;
        point.vx *= .84; point.vy *= .84;
        if (point.node.kind !== "root" && drag?.id !== point.node.id) {
          point.x += point.vx; point.y += point.vy;
        }
      }
      draw();
      frame = requestAnimationFrame(simulate);
    }

    function resize() {
      const rect = canvas!.getBoundingClientRect();
      width = rect.width; height = rect.height;
      const ratio = window.devicePixelRatio || 1;
      canvas!.width = Math.round(width * ratio);
      canvas!.height = Math.round(height * ratio);
      draw();
    }
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    frame = requestAnimationFrame(simulate);

    function position(event: PointerEvent | WheelEvent) {
      const rect = canvas!.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    }
    function pointerDown(event: PointerEvent) {
      const p = position(event), node = hit(p.x, p.y);
      drag = { id: node?.node.id || null, x: p.x, y: p.y, moved: false };
      canvas!.setPointerCapture(event.pointerId);
    }
    function pointerMove(event: PointerEvent) {
      const p = position(event);
      if (drag) {
        const dx = p.x - drag.x, dy = p.y - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 2) drag.moved = true;
        if (drag.id) {
          const point = byId.get(drag.id);
          if (point) { const w = world(p.x, p.y); point.x = w.x; point.y = w.y; }
        } else { camera.x += dx; camera.y += dy; }
        drag.x = p.x; drag.y = p.y;
      }
      const next = hit(p.x, p.y)?.node.id || null;
      if (next !== hovered) hovered = next;
      canvas!.style.cursor = drag ? "grabbing" : hovered ? "pointer" : "grab";
      draw();
    }
    function pointerUp(event: PointerEvent) {
      const p = position(event);
      if (drag && !drag.moved) propsRef.current.onSelect(hit(p.x, p.y)?.node.id || null);
      drag = null;
    }
    function pointerLeave() { hovered = null; if (!drag) draw(); }
    function wheel(event: WheelEvent) {
      event.preventDefault();
      const p = position(event), before = world(p.x, p.y);
      camera.zoom = Math.max(.45, Math.min(2.2, camera.zoom * (event.deltaY > 0 ? .9 : 1.1)));
      camera.x = p.x - width / 2 - before.x * camera.zoom;
      camera.y = p.y - height / 2 - before.y * camera.zoom;
      draw();
    }
    canvas.addEventListener("pointerdown", pointerDown);
    canvas.addEventListener("pointermove", pointerMove);
    canvas.addEventListener("pointerup", pointerUp);
    canvas.addEventListener("pointercancel", pointerUp);
    canvas.addEventListener("pointerleave", pointerLeave);
    canvas.addEventListener("wheel", wheel, { passive: false });
    return () => {
      cancelAnimationFrame(frame); observer.disconnect();
      canvas.removeEventListener("pointerdown", pointerDown);
      canvas.removeEventListener("pointermove", pointerMove);
      canvas.removeEventListener("pointerup", pointerUp);
      canvas.removeEventListener("pointercancel", pointerUp);
      canvas.removeEventListener("pointerleave", pointerLeave);
      canvas.removeEventListener("wheel", wheel);
    };
  }, [data]);

  return <canvas ref={canvasRef} className="graph-canvas" aria-label="Interactive knowledge graph" />;
}
