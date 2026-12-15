import type { GraphNodeKind } from "@/entities/graph/model/types";

export const nodeColors: Record<GraphNodeKind, string> = {
  root: "#d6fb85",
  project: "#8bc7ff",
  tech: "#c2a6ff",
  note: "#ffcb96",
};
