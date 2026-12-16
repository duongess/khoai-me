import type { PortfolioTreeNode, RadialLayout, RadialLayoutNode } from "@/entities/graph/model/types";

const FULL_CIRCLE = 2 * Math.PI;
const PRIMARY_RADIUS = 145;
const DEEP_STEP = 110;

function visibleChildren(node: PortfolioTreeNode, expandedIds: ReadonlySet<string>): PortfolioTreeNode[] {
  return expandedIds.has(node.id) ? node.children ?? [] : [];
}

/** Places visible children in compact sectors around their parent, in source order. */
export function computeRadialLayout(root: PortfolioTreeNode, expandedIds: ReadonlySet<string>): RadialLayout {
  const nodes: RadialLayoutNode[] = [];
  const links: RadialLayout["links"] = [];
  function place(node: PortfolioTreeNode, parentId: string | null, depth: number, x: number, y: number, sector: number) {
    nodes.push({ id: node.id, data: node, parentId, depth, angle: depth ? Math.atan2(y, x) : 0, radius: Math.hypot(x, y), x, y });
    if (parentId) links.push({ source: parentId, target: node.id });
    const children = visibleChildren(node, expandedIds);
    if (!children.length) return;
    if (depth === 0) {
      children.forEach((child, index) => {
        const heading = -Math.PI / 2 + index * FULL_CIRCLE / children.length;
        place(child, node.id, 1, Math.cos(heading) * PRIMARY_RADIUS, Math.sin(heading) * PRIMARY_RADIUS, FULL_CIRCLE / children.length);
      });
      return;
    }
    const outward = Math.atan2(y, x);
    const desiredSpread = Math.min(140, Math.max(40, (children.length - 1) * 30)) * Math.PI / 180;
    const spread = children.length === 1 ? 0 : Math.min(desiredSpread, sector * 0.85);
    const step = Math.max(95, DEEP_STEP - (depth - 1) * 5);
    children.forEach((child, index) => {
      const heading = outward + (children.length === 1 ? 0 : (index / (children.length - 1) - 0.5) * spread);
      place(child, node.id, depth + 1, x + Math.cos(heading) * step, y + Math.sin(heading) * step,
        children.length === 1 ? sector : spread / children.length);
    });
  }

  place(root, null, 0, 0, 0, FULL_CIRCLE);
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
