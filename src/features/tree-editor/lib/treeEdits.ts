import type { PortfolioTreeNode } from "@/entities/graph/model/types";

export function updateTreeNode(root: PortfolioTreeNode, id: string, change: (node: PortfolioTreeNode) => PortfolioTreeNode): PortfolioTreeNode {
  if (root.id === id) return change(root);
  if (!root.children?.length) return root;
  const children = root.children.map((child) => updateTreeNode(child, id, change));
  return children.some((child, index) => child !== root.children![index]) ? { ...root, children } : root;
}

export function removeTreeNode(root: PortfolioTreeNode, id: string): PortfolioTreeNode {
  if (!root.children?.length) return root;
  const children = root.children.filter((child) => child.id !== id).map((child) => removeTreeNode(child, id));
  return children.length !== root.children.length || children.some((child, index) => child !== root.children![index])
    ? { ...root, children: children.length ? children : undefined } : root;
}

export interface TreeValidationIssue {
  code: "invalid-id" | "duplicate-id";
  id: string;
}

export function validateTreeForSave(root: PortfolioTreeNode): TreeValidationIssue | null {
  const ids = new Set<string>();
  function visit(node: PortfolioTreeNode): TreeValidationIssue | null {
    if (typeof node.id !== "string" || !node.id.trim()) return { code: "invalid-id", id: String(node.id ?? "") };
    if (ids.has(node.id)) return { code: "duplicate-id", id: node.id };
    ids.add(node.id);
    for (const child of node.children ?? []) {
      const error = visit(child);
      if (error) return error;
    }
    return null;
  }
  return visit(root);
}
