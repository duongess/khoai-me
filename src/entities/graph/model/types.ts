import type { BilingualText, ProfileInfo, ProjectItem } from "@/entities/profile/model/types";

export type GraphNodeKind = "root" | "project" | "tech" | "note";

export interface GraphNode {
  id: string;
  kind: GraphNodeKind;
  label: string;
  summary?: BilingualText;
  project?: ProjectItem;
  profile?: ProfileInfo;
  year?: string;
}

export interface GraphEdge {
  source: string;
  target: string;
}

export interface GraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
}
