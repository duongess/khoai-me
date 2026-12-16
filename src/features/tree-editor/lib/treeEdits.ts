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
  code: "invalid-id" | "duplicate-id" | "invalid-kind" | "missing-label" | "missing-summary" | "missing-content" | "manual-coordinates" | "invalid-avatar" | "invalid-color" | "incomplete-link" | "incomplete-orbit-action" | "duplicate-orbit-action" | "invalid-root";
  id: string;
}

export function validateTreeForSave(root: PortfolioTreeNode): TreeValidationIssue | null {
  const ids = new Set<string>();
  function visit(node: PortfolioTreeNode): TreeValidationIssue | null {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(node.id)) return { code: "invalid-id", id: node.id };
    if (ids.has(node.id)) return { code: "duplicate-id", id: node.id };
    ids.add(node.id);
    if (!["root", "category", "branch", "leaf"].includes(node.kind)) return { code: "invalid-kind", id: node.id };
    if (!node.label.vi.trim() || !node.label.en.trim()) return { code: "missing-label", id: node.id };
    for (const field of ["summary", "content"] as const) {
      const value = node[field];
      if (value && (!value.vi.trim() || !value.en.trim())) return { code: field === "summary" ? "missing-summary" : "missing-content", id: node.id };
    }
    if ("fx" in node || "fy" in node) return { code: "manual-coordinates", id: node.id };
    if (node.avatarUrl !== undefined && !node.avatarUrl.trim()) return { code: "invalid-avatar", id: node.id };
    if (node.color !== undefined && !/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(node.color)) return { code: "invalid-color", id: node.id };
    for (const link of node.links ?? []) {
      if (!link.label.vi.trim() || !link.label.en.trim() || !link.url.trim() ||
          (link.avatarUrl !== undefined && !link.avatarUrl.trim())) return { code: "incomplete-link", id: node.id };
    }
    const actionIds = new Set<string>();
    for (const action of node.orbitActions ?? []) {
      if (!action.id.trim() || !action.label.vi.trim() || !action.label.en.trim() || !action.icon.trim() ||
          (action.actionType !== undefined && !["link", "inspect"].includes(action.actionType)) ||
          (action.actionType === "link" && !action.url?.trim()) ||
          (action.url !== undefined && !action.url.trim())) return { code: "incomplete-orbit-action", id: node.id };
      if (actionIds.has(action.id)) return { code: "duplicate-orbit-action", id: node.id };
      actionIds.add(action.id);
    }
    for (const child of node.children ?? []) {
      const error = visit(child);
      if (error) return error;
    }
    return null;
  }
  if (root.id !== "root" || root.kind !== "root") return { code: "invalid-root", id: root.id };
  return visit(root);
}
