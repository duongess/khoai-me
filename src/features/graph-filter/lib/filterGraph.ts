import type { GraphData, GraphNodeKind } from "@/entities/graph/model/types";

export type Category = "all" | Exclude<GraphNodeKind, "root">;

export function matchingNodeIds(data: GraphData, category: Category, query: string): Set<string> {
  const normalized = query.trim().toLocaleLowerCase();
  return new Set(data.nodes.filter((node) => {
    const categoryMatches = category === "all" || node.kind === category;
    const searchable = [node.label, node.summary?.en, node.summary?.vi,
      node.project?.description.en, node.project?.description.vi,
      node.project?.category.en, node.project?.category.vi,
      ...(node.project?.tags || [])].filter(Boolean).join(" ").toLocaleLowerCase();
    return categoryMatches && (!normalized || searchable.includes(normalized));
  }).map((node) => node.id));
}
