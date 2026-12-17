"use client";

import { ArrowUpRight, CornerDownRight } from "lucide-react";
import type { PortfolioTreeNode } from "@/entities/graph/model/types";
import type { Language } from "@/entities/profile/model/types";
import { copy, t } from "@/shared/lib/i18n";

interface Props {
  root: PortfolioTreeNode;
  language: Language;
  onDetails: (id: string) => void;
  onGraph: (id: string) => void;
}

export function TreeListView({ root, language, onDetails, onGraph }: Props) {
  const c = copy[language];
  function renderNode(node: PortfolioTreeNode, depth: number) {
    return <li key={node.id}>
      <div className={`tree-list-row depth-${Math.min(depth, 3)}`}>
        <span className={`list-node-glyph kind-${node.kind}`}>{depth > 0 && <CornerDownRight size={15} />}</span>
        <div className="list-node-copy"><span className="list-node-kind">{node.kind === "root" ? c.about : node.kind === "category" ? (language === "vi" ? "Danh mục" : "Category") : node.kind === "branch" ? (language === "vi" ? "Nhánh" : "Branch") : (language === "vi" ? "Nút" : "Node")}</span><h2>{t(node.label, language)}</h2>{node.summary && <p>{t(node.summary, language)}</p>}</div>
        <div className="list-node-actions"><button onClick={() => onDetails(node.id)}>{c.details}</button><button onClick={() => onGraph(node.id)} aria-label={`${c.openGraph}: ${t(node.label, language)}`} title={c.openGraph}><ArrowUpRight size={17} /></button></div>
      </div>
      {node.children?.length ? <ul>{node.children.map((child) => renderNode(child, depth + 1))}</ul> : null}
    </li>;
  }

  return <main className="tree-list-screen"><div className="tree-list-content"><header className="list-hero"><span className="list-eyebrow">DUONG / KNOWLEDGE MAP</span><h1>{c.exploreTree}<span>.</span></h1><p>{c.listIntro}</p></header><div className="list-section-heading"><span>{c.allNodes}</span><span>{language === "vi" ? "CHỌN MỘT NÚT ĐỂ XEM CHI TIẾT" : "SELECT A NODE FOR DETAILS"}</span></div><ul className="tree-list-root">{renderNode(root, 0)}</ul><footer>DUONG. <span>2026 / PORTFOLIO</span></footer></div></main>;
}
