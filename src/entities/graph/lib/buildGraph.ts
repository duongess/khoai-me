import type { GraphData, GraphNode } from "@/entities/graph/model/types";
import type { ProfileInfo, ProjectItem } from "@/entities/profile/model/types";

export function buildGraph(profile: ProfileInfo, projects: ProjectItem[]): GraphData {
  const nodes: GraphNode[] = [
    { id: profile.id, kind: "root", label: profile.name, summary: profile.bio, profile },
  ];
  const edges: GraphData["edges"] = [];
  const seenTags = new Set<string>();

  for (const project of projects) {
    nodes.push({
      id: project.id,
      kind: "project",
      label: project.name,
      summary: project.summary,
      project,
      year: project.year,
    });
    edges.push({ source: profile.id, target: project.id });
    for (const tag of project.tags) {
      const tagId = `tech:${tag.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
      if (!seenTags.has(tagId)) {
        seenTags.add(tagId);
        nodes.push({ id: tagId, kind: "tech", label: tag });
      }
      edges.push({ source: project.id, target: tagId });
    }
  }

  return { nodes, edges };
}
