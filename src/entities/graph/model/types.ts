import type { BilingualText, ProfileInfo, ProjectItem } from "@/entities/profile/model/types";

export type PortfolioTreeNodeKind = "root" | "category" | "branch" | "leaf";

export interface PortfolioTreeLink {
  label?: Partial<BilingualText>;
  url?: string;
  avatarUrl?: string;
}

export interface PortfolioOrbitAction {
  id: string;
  label?: Partial<BilingualText>;
  icon?: string;
  url?: string;
  actionType?: "link" | "inspect";
}

export interface PortfolioTreeNode {
  id: string;
  kind: PortfolioTreeNodeKind;
  label?: Partial<BilingualText>;
  summary?: Partial<BilingualText>;
  content?: Partial<BilingualText>;
  tags?: string[];
  links?: PortfolioTreeLink[];
  avatarUrl?: string;
  color?: string;
  icon?: string;
  iconColor?: string;
  orbitActions?: PortfolioOrbitAction[];
  children?: PortfolioTreeNode[];
}

export interface RadialLayoutNode {
  id: string;
  data: PortfolioTreeNode;
  parentId: string | null;
  depth: number;
  angle: number;
  radius: number;
  x: number;
  y: number;
}

export interface RadialLayoutLink {
  source: string;
  target: string;
}

export interface WorldBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  width: number;
  height: number;
}

export interface RadialLayout {
  nodes: RadialLayoutNode[];
  links: RadialLayoutLink[];
  worldBounds: WorldBounds;
}

// Kept for the current canvas and list views until those widgets adopt the tree.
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
