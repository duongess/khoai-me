import type { Language } from "@/entities/profile/model/types";

export type ViewMode = "graph" | "list";
export interface UrlState { nodeId: string | null; language: Language; view: ViewMode }

export function readUrlState(): UrlState {
  const params = new URLSearchParams(window.location.search);
  const stored = window.localStorage.getItem("khoai-language");
  return {
    nodeId: params.get("node"),
    language: params.get("lang") === "en" || params.get("lang") === "vi"
      ? params.get("lang") as Language : stored === "en" ? "en" : "vi",
    view: params.get("view") === "list" ? "list" : "graph",
  };
}

export function writeUrlState(state: UrlState): void {
  const url = new URL(window.location.href);
  if (state.nodeId) url.searchParams.set("node", state.nodeId);
  else url.searchParams.delete("node");
  url.searchParams.set("lang", state.language);
  if (state.view === "list") url.searchParams.set("view", "list");
  else url.searchParams.delete("view");
  window.history.replaceState(null, "", url);
  window.localStorage.setItem("khoai-language", state.language);
}
