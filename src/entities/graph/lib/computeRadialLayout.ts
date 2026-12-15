import { hierarchy, tree } from "d3-hierarchy";
import type { PortfolioTreeNode, RadialLayout } from "@/entities/graph/model/types";

/** Computes the visible part of a rooted portfolio tree without mutating its source. */
export function computeRadialLayout(
  root: PortfolioTreeNode,
  expandedIds: ReadonlySet<string>,
  maxRadius = 360,
): RadialLayout {
  function visibleSubtree(node: PortfolioTreeNode): PortfolioTreeNode {
    return {
      ...node,
      children: expandedIds.has(node.id)
        ? node.children?.map(visibleSubtree)
        : undefined,
    };
  }

  const visibleRoot = hierarchy(visibleSubtree(root), (node) => node.children);
  const positionedRoot = tree<PortfolioTreeNode>()
    .size([2 * Math.PI, maxRadius])
    .separation((a, b) => (a.parent === b.parent ? 1.2 : 2.2) / a.depth)(visibleRoot);

  const nodes = positionedRoot.descendants().map((entry) => {
    const angle = entry.x;
    const radius = entry.y;
    const computedX = Math.cos(angle - Math.PI / 2) * radius;
    const computedY = Math.sin(angle - Math.PI / 2) * radius;
    const manuallyPositioned = Number.isFinite(entry.data.fx) && Number.isFinite(entry.data.fy);
    return {
      id: entry.data.id,
      data: entry.data,
      parentId: entry.parent?.data.id ?? null,
      depth: entry.depth,
      angle,
      radius,
      x: entry.depth === 0 ? 0 : manuallyPositioned ? entry.data.fx! : computedX,
      y: entry.depth === 0 ? 0 : manuallyPositioned ? entry.data.fy! : computedY,
    };
  });
  const links = nodes.flatMap((node) => node.parentId
    ? [{ source: node.parentId, target: node.id }]
    : []);

  return { nodes, links };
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
