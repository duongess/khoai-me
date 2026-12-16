import type { PortfolioTreeNode, RadialLayout, RadialLayoutNode } from "@/entities/graph/model/types";

const FULL_CIRCLE = 2 * Math.PI;
export const WORLD_WIDTH = 2200;
export const WORLD_HEIGHT = 1400;
export const WORLD_PADDING = 100;
export const MIN_NODE_GAP = 125;
export const BASE_STEP_RADIUS = 165;

function clamp(value: number, limit: number): number {
  return Math.max(-limit, Math.min(limit, value));
}

function spacingRadius(count: number, spread: number, wraps: boolean): number {
  if (count < 2) return BASE_STEP_RADIUS;
  const intervals = wraps ? count : count - 1;
  const angleStep = spread / intervals;
  const arcRadius = (count - 1) * MIN_NODE_GAP / Math.max(spread, 0.45);
  const chordRadius = MIN_NODE_GAP / (2 * Math.sin(angleStep / 2));
  return Math.max(BASE_STEP_RADIUS, arcRadius, chordRadius);
}

function visibleChildren(node: PortfolioTreeNode, expandedIds: ReadonlySet<string>): PortfolioTreeNode[] {
  return expandedIds.has(node.id) ? node.children ?? [] : [];
}

/** Places visible siblings with minimum chord clearance inside a fixed world frame. */
export function computeRadialLayout(root: PortfolioTreeNode, expandedIds: ReadonlySet<string>): RadialLayout {
  const nodes: RadialLayoutNode[] = [];
  const links: RadialLayout["links"] = [];
  const xLimit = WORLD_WIDTH / 2 - WORLD_PADDING;
  const yLimit = WORLD_HEIGHT / 2 - WORLD_PADDING;
  function placeGroup(parent: PortfolioTreeNode, children: PortfolioTreeNode[], x: number, y: number, depth: number, headings: number[], baseRadius: number) {
    let best: { x: number; y: number }[] = [];
    let bestGap = -Infinity;
    for (let radius = baseRadius; radius <= baseRadius + 500; radius += 5) {
      const positions = headings.map((heading) => ({
        x: clamp(x + Math.cos(heading) * radius, xLimit),
        y: clamp(y + Math.sin(heading) * radius, yLimit),
      }));
      let smallestGap = Infinity;
      for (let first = 0; first < positions.length; first++) {
        for (let second = first + 1; second < positions.length; second++) {
          smallestGap = Math.min(smallestGap, Math.hypot(
            positions[first].x - positions[second].x,
            positions[first].y - positions[second].y,
          ));
        }
      }
      if (smallestGap > bestGap) { best = positions; bestGap = smallestGap; }
      if (smallestGap >= MIN_NODE_GAP - 0.001) break;
    }
    children.forEach((child, index) => place(child, parent.id, depth + 1, best[index].x, best[index].y));
  }

  function place(node: PortfolioTreeNode, parentId: string | null, depth: number, x: number, y: number) {
    x = clamp(x, xLimit);
    y = clamp(y, yLimit);
    nodes.push({ id: node.id, data: node, parentId, depth, angle: depth ? Math.atan2(y, x) : 0, radius: Math.hypot(x, y), x, y });
    if (parentId) links.push({ source: parentId, target: node.id });
    const children = visibleChildren(node, expandedIds);
    if (!children.length) return;
    if (depth === 0) {
      const radius = spacingRadius(children.length, FULL_CIRCLE, true);
      const headings = children.map((_, index) => -Math.PI / 2 + index * FULL_CIRCLE / children.length);
      placeGroup(node, children, x, y, depth, headings, radius);
      return;
    }
    const outward = Math.atan2(y, x);
    const spread = children.length === 1 ? 0 : Math.min(210, Math.max(80, children.length * 40)) * Math.PI / 180;
    const step = spacingRadius(children.length, spread, false);
    const headings = children.map((_, index) => outward + (children.length === 1 ? 0 : (index / (children.length - 1) - 0.5) * spread));
    placeGroup(node, children, x, y, depth, headings, step);
  }

  place(root, null, 0, 0, 0);
  return { nodes, links };
}

/** Revision invalidates memoized callers while coordinates remain deterministic. */
export function recalculateLayout(root: PortfolioTreeNode, expandedIds: ReadonlySet<string>, revision = 0): RadialLayout {
  void revision;
  return computeRadialLayout(root, expandedIds);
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
