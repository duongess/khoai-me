import type { PortfolioTreeNode } from "@/entities/graph/model/types";
import type { Language } from "@/entities/profile/model/types";

export function flattenTree(root: PortfolioTreeNode): PortfolioTreeNode[] {
  return [root, ...(root.children ?? []).flatMap(flattenTree)];
}

export function searchTree(root: PortfolioTreeNode, query: string, language: Language): PortfolioTreeNode[] {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return [];
  return flattenTree(root).filter((node) => [
    node.id,
    node.label?.[language], node.label?.[language === "vi" ? "en" : "vi"],
    node.summary?.vi, node.summary?.en,
    node.content?.vi, node.content?.en,
    ...(node.tags ?? []),
  ].filter(Boolean).join(" ").toLocaleLowerCase().includes(needle)).slice(0, 12);
}
