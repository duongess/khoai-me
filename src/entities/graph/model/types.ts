import type { BilingualText, ProfileInfo, ProjectItem } from "@/entities/profile/model/types";

export type PortfolioTreeNodeKind = "root" | "category" | "branch" | "leaf";

export interface PortfolioTreeLink {
  label: BilingualText;
  url: string;
}

export interface PortfolioSocial {
  id: string;
  label: string;
  url: string;
  icon: string;
}

export interface PortfolioOrbitAction {
  id: string;
  label: BilingualText;
  icon: string;
  url?: string;
  actionType?: "link" | "inspect";
}

export interface PortfolioTreeNode {
  id: string;
  kind: PortfolioTreeNodeKind;
  label: BilingualText;
  summary?: BilingualText;
  content?: BilingualText;
  tags?: string[];
  links?: PortfolioTreeLink[];
  avatarUrl?: string;
  socials?: PortfolioSocial[];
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

export interface RadialLayout {
  nodes: RadialLayoutNode[];
  links: RadialLayoutLink[];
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
