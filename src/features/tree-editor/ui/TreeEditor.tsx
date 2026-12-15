"use client";

import { useEffect, useState } from "react";
import type { PortfolioTreeLink, PortfolioTreeNode, PortfolioTreeNodeKind } from "@/entities/graph/model/types";
import type { Language } from "@/entities/profile/model/types";
import { validateTreeForSave, type TreeValidationIssue } from "../lib/treeEdits";
import "./tree-editor.css";

export interface TreeEditorProps {
  tree: PortfolioTreeNode;
  node: PortfolioTreeNode | null;
  language: Language;
  editMode: boolean;
  onMode: (active: boolean) => void;
  onPatch: (id: string, patch: Partial<PortfolioTreeNode>) => void;
  onRename: (id: string, nextId: string) => string | null;
  onAddChild: (id: string) => void;
  onDelete: (id: string) => void;
  onResetLayout: (id: string) => void;
}

type PickerWindow = Window & {
  showOpenFilePicker?: (options: { types: { description: string; accept: Record<string, string[]> }[] }) => Promise<FileSystemFileHandle[]>;
};

const labels = {
  vi: { toggle: "Chế độ sửa (E)", link: "Liên kết graph.json", save: "Lưu (Ctrl+S)", copy: "Sao chép JSON", linked: "Đã liên kết", select: "Chọn một nút trên đồ thị để sửa.", id: "Mã nút", kind: "Loại", label: "Nhãn", close: "Đóng trình sửa", vi: "Tiếng Việt", en: "Tiếng Anh", summary: "Tóm tắt", content: "Nội dung", tags: "Thẻ (ngăn bằng dấu phẩy)", links: "Liên kết", url: "URL", addLink: "+ Thêm liên kết", removeLink: "Xóa liên kết", x: "Tọa độ X", y: "Tọa độ Y", reset: "Đặt lại bố cục tự động", add: "+ Thêm nút con", delete: "Xóa nút", confirm: "Xóa nút này và tất cả nút con?", copied: "Đã sao chép JSON.", saved: "Đã lưu graph.json.", pickerMissing: "Trình duyệt này không hỗ trợ chọn tệp. Dùng Sao chép JSON.", linkFirst: "Liên kết graph.json trước khi lưu.", invalidId: "Mã nút chỉ gồm chữ thường, số và dấu gạch ngang.", invalidFile: "Hãy chọn tệp có tên graph.json.", duplicateId: "Mã nút đã tồn tại", invalidCoordinate: "Tọa độ không hợp lệ" },
  en: { toggle: "Edit Mode (E)", link: "Link graph.json", save: "Save (Ctrl+S)", copy: "Copy JSON", linked: "Linked", select: "Select a graph node to edit it.", id: "Node ID", kind: "Kind", label: "Label", close: "Close editor", vi: "Vietnamese", en: "English", summary: "Summary", content: "Content", tags: "Tags (comma-separated)", links: "Links", url: "URL", addLink: "+ Add Link", removeLink: "Remove Link", x: "X coordinate", y: "Y coordinate", reset: "Reset Auto Layout", add: "+ Add Child Node", delete: "Delete Node", confirm: "Delete this node and all its children?", copied: "JSON copied.", saved: "graph.json saved.", pickerMissing: "This browser cannot select a file. Use Copy JSON.", linkFirst: "Link graph.json before saving.", invalidId: "Use lowercase letters, numbers, and hyphens for IDs.", invalidFile: "Choose a file named graph.json.", duplicateId: "Node ID already exists", invalidCoordinate: "Invalid coordinate" },
};

const validationMessages: Record<Language, Record<TreeValidationIssue["code"], string>> = {
  vi: { "invalid-id": "Mã nút không hợp lệ", "duplicate-id": "Mã nút trùng", "invalid-kind": "Loại nút không hợp lệ", "missing-label": "Thiếu nhãn VI hoặc EN", "missing-summary": "Thiếu tóm tắt VI hoặc EN", "missing-content": "Thiếu nội dung VI hoặc EN", "invalid-coordinates": "Tọa độ không hợp lệ", "incomplete-link": "Liên kết chưa đầy đủ", "invalid-root": "Nút gốc phải giữ mã và loại root" },
  en: { "invalid-id": "Invalid node ID", "duplicate-id": "Duplicate node ID", "invalid-kind": "Invalid node kind", "missing-label": "Missing VI or EN label", "missing-summary": "Missing VI or EN summary", "missing-content": "Missing VI or EN content", "invalid-coordinates": "Invalid coordinates", "incomplete-link": "Incomplete link", "invalid-root": "The root ID and kind must remain root" },
};

function validationText(issue: TreeValidationIssue, language: Language): string {
  return `${validationMessages[language][issue.code]}: ${issue.id}`;
}

function errorText(error: unknown): string { return error instanceof Error ? error.message : String(error); }

export default function TreeEditor({ tree, node, language, editMode, onMode, onPatch, onRename, onAddChild, onDelete, onResetLayout }: TreeEditorProps) {
  const tagsValue = (node?.tags ?? []).join(", ");
  const [handle, setHandle] = useState<FileSystemFileHandle | null>(null);
  const [status, setStatus] = useState("");
  const [draftId, setDraftId] = useState(node?.id ?? "");
  const [draftTags, setDraftTags] = useState(tagsValue);
  const [draftX, setDraftX] = useState(node?.fx?.toString() ?? "");
  const [draftY, setDraftY] = useState(node?.fy?.toString() ?? "");
  const c = labels[language];

  useEffect(() => setDraftId(node?.id ?? ""), [node?.id]);
  useEffect(() => setDraftTags(tagsValue), [node?.id, tagsValue]);
  useEffect(() => setDraftX(node?.fx?.toString() ?? ""), [node?.id, node?.fx]);
  useEffect(() => setDraftY(node?.fy?.toString() ?? ""), [node?.id, node?.fy]);

  async function linkFile() {
    const picker = (window as PickerWindow).showOpenFilePicker;
    if (!picker) { setStatus(c.pickerMissing); return; }
    try {
      const [chosen] = await picker({ types: [{ description: "JSON", accept: { "application/json": [".json"] } }] });
      if (chosen?.name !== "graph.json") { setStatus(c.invalidFile); return; }
      setHandle(chosen); setStatus(`${c.linked}: ${chosen.name}`);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setStatus(errorText(error));
    }
  }

  async function save() {
    const validation = validateTreeForSave(tree);
    if (validation) { setStatus(validationText(validation, language)); return; }
    if (!handle) { setStatus(c.linkFirst); return; }
    try {
      const writable = await handle.createWritable();
      await writable.write(JSON.stringify(tree, null, 2) + "\n");
      await writable.close();
      setStatus(c.saved);
    } catch (error) { setStatus(errorText(error)); }
  }

  async function copyJson() {
    const validation = validateTreeForSave(tree);
    if (validation) { setStatus(validationText(validation, language)); return; }
    try {
      await navigator.clipboard.writeText(JSON.stringify(tree, null, 2) + "\n");
      setStatus(c.copied);
    } catch (error) { setStatus(errorText(error)); }
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "s" && (event.ctrlKey || event.metaKey) && editMode) {
        event.preventDefault();
        const focused = document.activeElement;
        if (focused instanceof HTMLElement && focused.closest(".tree-editor-fields")) {
          focused.blur();
          window.setTimeout(() => document.querySelector<HTMLButtonElement>("[data-tree-editor-save]")?.click(), 0);
        } else void save();
        return;
      }
      const target = event.target;
      const typing = target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
      if (!typing && !event.ctrlKey && !event.metaKey && !event.altKey && event.key.toLowerCase() === "e") onMode(!editMode);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function setLocalized(field: "label" | "summary" | "content", locale: Language, value: string) {
    if (!node) return;
    const next = { vi: node[field]?.vi ?? "", en: node[field]?.en ?? "", [locale]: value };
    onPatch(node.id, { [field]: field !== "label" && !next.vi && !next.en ? undefined : next });
  }

  function setLink(index: number, patch: Partial<PortfolioTreeLink>) {
    if (!node) return;
    onPatch(node.id, { links: (node.links ?? []).map((link, current) => current === index ? { ...link, ...patch } : link) });
  }

  function commitId() {
    if (!node || draftId === node.id) return;
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(draftId)) { setStatus(c.invalidId); setDraftId(node.id); return; }
    const error = onRename(node.id, draftId);
    if (error) { setStatus(`${c.duplicateId}: ${draftId}`); setDraftId(node.id); }
    else setStatus("");
  }

  function commitCoordinate(axis: "fx" | "fy", text: string) {
    if (!node || node.id === "root") return;
    if (text === "") { onResetLayout(node.id); return; }
    const number = Number(text);
    if (!Number.isFinite(number)) { setStatus(`${c.invalidCoordinate}: ${axis}`); return; }
    onPatch(node.id, { fx: axis === "fx" ? number : node.fx ?? 0, fy: axis === "fy" ? number : node.fy ?? 0 });
  }

  return <>
    <button className={`tree-edit-toggle ${editMode ? "active" : ""}`} onClick={() => onMode(!editMode)} aria-pressed={editMode}>{c.toggle}</button>
    {editMode && <aside className="tree-editor" aria-label={c.toggle}>
      <div className="tree-editor-head"><strong>{c.toggle}</strong><button onClick={() => onMode(false)} aria-label={c.close}>×</button></div>
      <div className="tree-editor-file"><button onClick={() => void linkFile()}>{c.link}</button><button data-tree-editor-save onClick={() => void save()}>{c.save}</button><button onClick={() => void copyJson()}>{c.copy}</button></div>
      {handle && <small className="tree-editor-handle">{c.linked}: {handle.name}</small>}
      {status && <p className="tree-editor-status" role="status">{status}</p>}
      {node ? <div className="tree-editor-fields" key={node.id}>
        <label>{c.id}<input value={draftId} disabled={node.id === "root"} onChange={(event) => setDraftId(event.target.value)} onBlur={commitId} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} /></label>
        <label>{c.kind}<select value={node.kind} disabled={node.id === "root"} onChange={(event) => onPatch(node.id, { kind: event.target.value as PortfolioTreeNodeKind })}><option value="category">{language === "vi" ? "Danh mục" : "Category"}</option><option value="branch">{language === "vi" ? "Nhánh" : "Branch"}</option><option value="leaf">{language === "vi" ? "Lá" : "Leaf"}</option>{node.id === "root" && <option value="root">{language === "vi" ? "Gốc" : "Root"}</option>}</select></label>
        {(["label", "summary", "content"] as const).map((field) => <fieldset key={field}><legend>{field === "label" ? c.label : field === "summary" ? c.summary : c.content}</legend>
          {(["vi", "en"] as const).map((locale) => <label key={locale}>{c[locale]}{field === "content" ? <textarea rows={5} value={node[field]?.[locale] ?? ""} onChange={(event) => setLocalized(field, locale, event.target.value)} /> : <input value={node[field]?.[locale] ?? ""} onChange={(event) => setLocalized(field, locale, event.target.value)} />}</label>)}
        </fieldset>)}
        <label>{c.tags}<input value={draftTags} onChange={(event) => setDraftTags(event.target.value)} onBlur={() => onPatch(node.id, { tags: draftTags.split(",").map((tag) => tag.trim()).filter(Boolean) })} /></label>
        <fieldset><legend>{c.links}</legend>{(node.links ?? []).map((link, index) => <div className="tree-editor-link" key={index}>
          <label>{c.vi}<input value={link.label.vi} onChange={(event) => setLink(index, { label: { ...link.label, vi: event.target.value } })} /></label>
          <label>{c.en}<input value={link.label.en} onChange={(event) => setLink(index, { label: { ...link.label, en: event.target.value } })} /></label>
          <label>{c.url}<input type="url" value={link.url} onChange={(event) => setLink(index, { url: event.target.value })} /></label>
          <button onClick={() => onPatch(node.id, { links: node.links?.filter((_, current) => current !== index) })}>{c.removeLink}</button>
        </div>)}<button onClick={() => onPatch(node.id, { links: [...(node.links ?? []), { label: { vi: "", en: "" }, url: "" }] })}>{c.addLink}</button></fieldset>
        <div className="tree-editor-coordinates"><label>{c.x}<input type="number" disabled={node.id === "root"} value={draftX} onChange={(event) => setDraftX(event.target.value)} onBlur={() => commitCoordinate("fx", draftX)} /></label><label>{c.y}<input type="number" disabled={node.id === "root"} value={draftY} onChange={(event) => setDraftY(event.target.value)} onBlur={() => commitCoordinate("fy", draftY)} /></label></div>
        <button onClick={() => onResetLayout(node.id)} disabled={node.id === "root"}>{c.reset}</button>
        <button className="tree-editor-add" onClick={() => onAddChild(node.id)}>{c.add}</button>
        {node.id !== "root" && <button className="tree-editor-delete" onClick={() => { if (window.confirm(c.confirm)) onDelete(node.id); }}>{c.delete}</button>}
      </div> : <p className="tree-editor-empty">{c.select}</p>}
    </aside>}
  </>;
}
