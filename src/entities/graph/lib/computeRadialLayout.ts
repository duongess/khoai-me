import type { PortfolioTreeNode, RadialLayout, RadialLayoutNode } from "@/entities/graph/model/types";

const FULL_CIRCLE = 2 * Math.PI;
const BOX_GAP = 10;
export const MIN_WORLD_WIDTH = 2200;
export const MIN_WORLD_HEIGHT = 1400;
export const PAN_MARGIN = 480;
export const MIN_NODE_GAP = 125;
export const BASE_STEP_RADIUS = 165;
export const MAX_STEP_RADIUS = 420;

interface Bounds { left: number; right: number; top: number; bottom: number }
interface Branch { node: PortfolioTreeNode; children: Branch[]; weight: number; bounds: Bounds }
const radii: Record<PortfolioTreeNode["kind"], number> = { root: 43, category: 21, branch: 17, leaf: 12 };

/** Draft data can carry a kind outside the finished tree schema. Keep its visual geometry finite. */
export function visualNodeKind(kind: PortfolioTreeNode["kind"]): PortfolioTreeNode["kind"] {
  return Object.prototype.hasOwnProperty.call(radii, kind) ? kind : "leaf";
}

/** Uses the widest localized label so one layout clears both languages. */
export function nodeVisualBounds(node: PortfolioTreeNode): Bounds {
  const kind = visualNodeKind(node.kind);
  const radius = radii[kind];
  const fontSize = kind === "root" ? 14 : 12;
  const estimateWidth = (label: string) => Math.min(150, Array.from(label).length * fontSize * 0.6);
  const labelWidth = Math.max(estimateWidth(node.label?.vi?.trim() || node.id), estimateWidth(node.label?.en?.trim() || node.id));
  const halfWidth = Math.max(radius + 3, labelWidth / 2 + 9);
  return { left: -halfWidth, right: halfWidth, top: -radius - (kind === "root" ? 14 : 10), bottom: radius + 10 + fontSize + 6 };
}

function fullBranch(node: PortfolioTreeNode): Branch {
  const bounds = nodeVisualBounds(node);
  const children = (node.children ?? []).map(fullBranch);
  return { node, children, bounds, weight: bounds.right - bounds.left + BOX_GAP + children.reduce((sum, child) => sum + child.weight, 0) };
}

function pushFromCollision(node: RadialLayoutNode, dx: number, dy: number) {
  const length = Math.hypot(node.x, node.y);
  const outwardX = length ? node.x / length : 0;
  const outwardY = length ? node.y / length : 0;
  const outwardShare = dx * outwardX + dy * outwardY > 0 ? 0.65 : 0;
  const distance = Math.hypot(dx, dy);
  node.x += dx * (1 - outwardShare) + outwardX * distance * outwardShare;
  node.y += dy * (1 - outwardShare) + outwardY * distance * outwardShare;
}

/** Computes fixed coordinates for the entire in-memory tree. */
export function computeRadialLayout(root: PortfolioTreeNode): RadialLayout {
  const nodes: RadialLayoutNode[] = [];
  const links: RadialLayout["links"] = [];
  const bounds = new Map<string, Bounds>();

  function place(branch: Branch, parent: RadialLayoutNode | null, heading: number, sector: number, distance: number) {
    const node: RadialLayoutNode = {
      id: branch.node.id, data: branch.node, parentId: parent?.id ?? null, depth: parent ? parent.depth + 1 : 0,
      angle: heading, radius: distance,
      x: parent ? parent.x + Math.cos(heading) * distance : 0,
      y: parent ? parent.y + Math.sin(heading) * distance : 0,
    };
    nodes.push(node);
    bounds.set(node.id, branch.bounds);
    if (parent) links.push({ source: parent.id, target: node.id });
    const children = branch.children;
    if (!children.length) return;
    // A category with several direct branches needs a broad upper fan even
    // when its root slot is narrow; deeper branches retain their own sectors.
    const spread = parent ? Math.min(210 * Math.PI / 180,
      node.depth === 1 && children.length >= 3 ? Math.max(sector * 0.9, Math.PI) : sector * 0.9) : FULL_CIRCLE;
    const weight = children.reduce((sum, child) => sum + child.weight, 0);
    // Root categories occupy the full circle in source order; descendants still
    // divide each category's sector according to their measured subtree weights.
    const shares = parent ? children.map((child) => spread * child.weight / weight)
      : children.map(() => FULL_CIRCLE / children.length);
    let cursor = parent ? heading - spread / 2 : -Math.PI / 2 - shares[0] / 2;
    const headings = shares.map((share) => { const angle = cursor + share / 2; cursor += share; return angle; });

    children.forEach((child, index) => {
      let step = BASE_STEP_RADIUS;
      for (const neighbor of [index - 1, index + 1]) {
        if (neighbor < 0 || neighbor >= children.length) continue;
        const separation = Math.abs(headings[index] - headings[neighbor]);
        const boxClearance = (child.bounds.right - child.bounds.left + children[neighbor].bounds.right - children[neighbor].bounds.left) / 2 + BOX_GAP;
        step = Math.max(step, Math.max(MIN_NODE_GAP, boxClearance) / (2 * Math.sin(Math.max(0.1, separation) / 2)));
      }
      place(child, node, headings[index], shares[index], Math.min(MAX_STEP_RADIUS, step));
    });
  }

  place(fullBranch(root), null, 0, FULL_CIRCLE, 0);

  // Fixed ordering and iteration limit keep full-tree placement deterministic.
  for (let iteration = 0; iteration < 80; iteration++) {
    let moved = false;
    for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
      const first = nodes[i], second = nodes[j], a = bounds.get(first.id)!, b = bounds.get(second.id)!;
      const overlapX = Math.min(first.x + a.right, second.x + b.right) - Math.max(first.x + a.left, second.x + b.left) + BOX_GAP;
      const overlapY = Math.min(first.y + a.bottom, second.y + b.bottom) - Math.max(first.y + a.top, second.y + b.top) + BOX_GAP;
      if (overlapX <= 0 || overlapY <= 0) continue;
      const horizontal = overlapX < overlapY;
      const distance = (horizontal ? overlapX : overlapY) + 0.5;
      const sign = horizontal ? Math.sign(second.x - first.x) || 1 : Math.sign(second.y - first.y) || 1;
      const dx = horizontal ? sign * distance : 0, dy = horizontal ? 0 : sign * distance;
      const firstShare = first.depth === 0 ? 0 : second.depth > first.depth ? 0.2 : 0.5;
      const before = [first.x, first.y, second.x, second.y];
      if (firstShare) pushFromCollision(first, -dx * firstShare, -dy * firstShare);
      pushFromCollision(second, dx * (1 - firstShare), dy * (1 - firstShare));
      if (second.parentId === first.id) { second.x += Math.cos(second.angle) * 2; second.y += Math.sin(second.angle) * 2; }
      moved ||= before.some((value, index) => Math.abs(value - [first.x, first.y, second.x, second.y][index]) > 0.01);
    }
    if (!moved) break;
  }
  for (const node of nodes) {
    node.angle = node.depth ? Math.atan2(node.y, node.x) : 0;
    node.radius = Math.hypot(node.x, node.y);
  }
  const envelope = nodes.reduce((box, node) => {
    const visual = bounds.get(node.id)!;
    return {
      minX: Math.min(box.minX, node.x + visual.left),
      maxX: Math.max(box.maxX, node.x + visual.right),
      minY: Math.min(box.minY, node.y + visual.top),
      maxY: Math.max(box.maxY, node.y + visual.bottom),
    };
  }, { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity });
  const minX = Math.min(envelope.minX - PAN_MARGIN, -MIN_WORLD_WIDTH / 2);
  const maxX = Math.max(envelope.maxX + PAN_MARGIN, MIN_WORLD_WIDTH / 2);
  const minY = Math.min(envelope.minY - PAN_MARGIN, -MIN_WORLD_HEIGHT / 2);
  const maxY = Math.max(envelope.maxY + PAN_MARGIN, MIN_WORLD_HEIGHT / 2);
  return { nodes, links, worldBounds: { minX, maxX, minY, maxY, width: maxX - minX, height: maxY - minY } };
}

/** Filters a precomputed preorder layout without changing any node coordinates. */
export function filterVisibleLayout(fullLayout: RadialLayout, expandedIds: ReadonlySet<string>): RadialLayout {
  const visibleIds = new Set<string>();
  const nodes = fullLayout.nodes.filter((node) => {
    if (node.parentId !== null && (!visibleIds.has(node.parentId) || !expandedIds.has(node.parentId))) return false;
    visibleIds.add(node.id);
    return true;
  });
  const links = fullLayout.links.filter((link) => visibleIds.has(link.source) && visibleIds.has(link.target));
  return { nodes, links, worldBounds: fullLayout.worldBounds };
}

/** Returns root-to-target breadcrumbs, or an empty path when the ID is unknown. */
export function getAncestorPath(root: PortfolioTreeNode, targetId: string): PortfolioTreeNode[] {
  function visit(node: PortfolioTreeNode, path: PortfolioTreeNode[]): PortfolioTreeNode[] | null {
    const next = [...path, node];
    if (node.id === targetId) return next;
    for (const child of node.children ?? []) {
      const found = visit(child, next);
      if (found) return found;
    }
    return null;
  }
  return visit(root, []) ?? [];
}
