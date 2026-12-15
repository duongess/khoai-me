import type { PortfolioTreeNode, RadialLayout, RadialLayoutNode } from "@/entities/graph/model/types";

const FULL_CIRCLE = 2 * Math.PI;
const RING_SPACING = 155;
const MIN_ZOOM = 0.42;
const MAX_LABEL_WIDTH = 150;

function visibleChildren(node: PortfolioTreeNode, expandedIds: ReadonlySet<string>): PortfolioTreeNode[] {
  return expandedIds.has(node.id) ? node.children ?? [] : [];
}

function labelFootprint(node: PortfolioTreeNode): number {
  const longest = Math.max(node.label.vi.length, node.label.en.length);
  // Canvas labels use a 12px font and a 150px width cap; reserve that space at minimum zoom.
  const labelWidth = Math.min(longest * 12, MAX_LABEL_WIDTH) / MIN_ZOOM;
  const nodeDiameter = node.kind === "root" ? 86 : node.kind === "category" ? 42 : node.kind === "branch" ? 34 : 24;
  return Math.max(labelWidth + 16, nodeDiameter + 24);
}

/** Allocates visible subtrees proportional angular sectors with deterministic child order. */
export function computeRadialLayout(root: PortfolioTreeNode, expandedIds: ReadonlySet<string>): RadialLayout {
  const weights = new Map<string, number>();
  function weight(node: PortfolioTreeNode): number {
    const children = visibleChildren(node, expandedIds);
    const value = children.length ? children.reduce((total, child) => total + weight(child), 0) : 1;
    weights.set(node.id, value);
    return value;
  }
  weight(root);

  const nodes: RadialLayoutNode[] = [];
  const links: RadialLayout["links"] = [];
  function place(node: PortfolioTreeNode, parentId: string | null, depth: number, start: number, end: number) {
    const angle = depth === 0 ? 0 : (start + end) / 2;
    nodes.push({ id: node.id, data: node, parentId, depth, angle, radius: 0, x: 0, y: 0 });
    if (parentId) links.push({ source: parentId, target: node.id });
    const children = visibleChildren(node, expandedIds);
    const total = children.reduce((sum, child) => sum + weights.get(child.id)!, 0);
    let cursor = start;
    for (const child of children) {
      const next = cursor + (end - start) * weights.get(child.id)! / total;
      place(child, node.id, depth + 1, cursor, next);
      cursor = next;
    }
  }

  const first = visibleChildren(root, expandedIds)[0];
  const firstShare = first ? FULL_CIRCLE * weights.get(first.id)! / weights.get(root.id)! : 0;
  const start = -Math.PI / 2 - firstShare / 2;
  place(root, null, 0, start, start + FULL_CIRCLE);

  const maxDepth = nodes.reduce((highest, node) => Math.max(highest, node.depth), 0);
  const ringRadii = [0];
  for (let depth = 1; depth <= maxDepth; depth++) {
    const ring = nodes.filter((node) => node.depth === depth).sort((a, b) => a.angle - b.angle);
    let radius = Math.max(depth * RING_SPACING, ringRadii[depth - 1] + RING_SPACING);
    if (ring.length > 1) {
      for (let index = 0; index < ring.length; index++) {
        const current = ring[index];
        const next = ring[(index + 1) % ring.length];
        const gap = index === ring.length - 1 ? next.angle + FULL_CIRCLE - current.angle : next.angle - current.angle;
        const requiredDistance = (labelFootprint(current.data) + labelFootprint(next.data)) / 2 + 20;
        radius = Math.max(radius, requiredDistance / (2 * Math.sin(gap / 2)));
      }
    }
    ringRadii[depth] = radius;
  }

  for (const node of nodes) {
    node.radius = ringRadii[node.depth];
    node.x = node.depth === 0 ? 0 : Math.cos(node.angle) * node.radius;
    node.y = node.depth === 0 ? 0 : Math.sin(node.angle) * node.radius;
  }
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
