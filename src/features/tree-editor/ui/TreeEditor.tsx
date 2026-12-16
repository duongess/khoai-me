"use client";

import { useEffect, useRef, useState } from "react";
import type { PortfolioOrbitAction, PortfolioTreeLink, PortfolioTreeNode, PortfolioTreeNodeKind } from "@/entities/graph/model/types";
import type { Language } from "@/entities/profile/model/types";
import { TreeInspector } from "@/widgets/tree-inspector/ui/TreeInspector";
import { validateTreeForSave, type TreeValidationIssue } from "../lib/treeEdits";
import { clearStoredGraphHandle, readStoredGraphHandle, storeGraphHandle } from "../lib/fileHandleStore";
import "./tree-editor.css";

export interface TreeEditorProps {
  tree: PortfolioTreeNode;
  node: PortfolioTreeNode | null;
  path: PortfolioTreeNode[];
  pendingDeleteNode: PortfolioTreeNode | null;
  language: Language;
  editMode: boolean;
  onMode: (active: boolean) => void;
  onClose: () => void;
  onSelect: (id: string) => void;
  onPatch: (id: string, patch: Partial<PortfolioTreeNode>) => void;
  onRename: (id: string, nextId: string) => string | null;
  onAddChild: (id: string) => void;
  onRequestDelete: (id: string) => void;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
}

type PickerWindow = Window & {
  showOpenFilePicker?: (options: { types: { description: string; accept: Record<string, string[]> }[] }) => Promise<FileSystemFileHandle[]>;
};
type WritableHandle = FileSystemFileHandle & {
  queryPermission?: (options: { mode: "readwrite" }) => Promise<PermissionState>;
  requestPermission?: (options: { mode: "readwrite" }) => Promise<PermissionState>;
};

const labels = {
  vi: { toggle: "Chế độ sửa (E)", link: "Liên kết graph.json", save: "Lưu (Ctrl+S)", download: "Tải graph.json", copy: "Sao chép JSON", linked: "Đã liên kết", linkedReady: "Đã nhớ graph.json — cấp quyền khi lưu", permissionDenied: "Quyền ghi đã bị từ chối. Liên kết lại graph.json để ghi trực tiếp.", handleNotStored: "Không thể nhớ liên kết sau khi tải lại trang.", select: "Chọn một nút trên đồ thị để sửa.", id: "Mã nút", kind: "Loại", label: "Nhãn", close: "Đóng trình sửa", vi: "Tiếng Việt", en: "Tiếng Anh", summary: "Tóm tắt", content: "Nội dung", tags: "Thẻ (ngăn bằng dấu phẩy)", links: "Liên kết", url: "URL", addLink: "+ Thêm liên kết", removeLink: "Xóa liên kết", avatar: "Ảnh đại diện (URL)", actions: "Bong bóng thao tác", actionId: "Mã thao tác", actionIcon: "Biểu tượng", actionType: "Kiểu thao tác", actionInspect: "Chi tiết", actionLink: "Liên kết", addAction: "+ Thêm thao tác", removeAction: "Xóa thao tác", add: "+ Thêm nút con", delete: "Xóa nút", confirm: "Xóa nút này và tất cả nút con?", copied: "Đã sao chép JSON.", copyFailed: "Không thể sao chép JSON trong trình duyệt này.", saved: "Đã lưu graph.json.", downloaded: "Đã tải graph.json. Chép tệp vào src/data/graph.json để áp dụng thay đổi.", writeFailed: "Không thể ghi trực tiếp; đã tải tệp thay thế.", pickerMissing: "Bộ chọn tệp cần http://localhost:3000 hoặc HTTPS và trình duyệt hỗ trợ. Lưu (Ctrl+S) sẽ tải graph.json thay thế.", invalidId: "Mã nút chỉ gồm chữ thường, số và dấu gạch ngang.", invalidFile: "Hãy chọn tệp có tên graph.json.", duplicateId: "Mã nút đã tồn tại" },
  en: { toggle: "Edit Mode (E)", link: "Link graph.json", save: "Save (Ctrl+S)", download: "Download graph.json", copy: "Copy JSON", linked: "Linked", linkedReady: "graph.json remembered — grant access on Save", permissionDenied: "Write permission was denied. Link graph.json again to save directly.", handleNotStored: "The link could not be remembered across reloads.", select: "Select a graph node to edit it.", id: "Node ID", kind: "Kind", label: "Label", close: "Close editor", vi: "Vietnamese", en: "English", summary: "Summary", content: "Content", tags: "Tags (comma-separated)", links: "Links", url: "URL", addLink: "+ Add Link", removeLink: "Remove Link", avatar: "Avatar URL", actions: "Orbit actions", actionId: "Action ID", actionIcon: "Icon", actionType: "Action type", actionInspect: "Inspect", actionLink: "Link", addAction: "+ Add action", removeAction: "Remove action", add: "+ Add Child Node", delete: "Delete Node", confirm: "Delete this node and all its children?", copied: "JSON copied.", copyFailed: "This browser could not copy the JSON.", saved: "graph.json saved.", downloaded: "graph.json downloaded. Move it to src/data/graph.json to apply your changes.", writeFailed: "Direct write failed; downloaded the file instead.", pickerMissing: "File picking requires http://localhost:3000 or HTTPS and a supported browser. Save (Ctrl+S) downloads graph.json instead.", invalidId: "Use lowercase letters, numbers, and hyphens for IDs.", invalidFile: "Choose a file named graph.json.", duplicateId: "Node ID already exists" },
};

const authoringLabels = {
  vi: { exit: "Thoát sửa", cancel: "Hủy", confirmDelete: "Xác nhận xóa", deleteWarning: "Nút này và tất cả nút con sẽ bị xóa khỏi cây đang chỉnh sửa. Chỉ lưu graph.json sau khi bạn muốn giữ thay đổi này.", deleteTitle: "Xóa nút và nhánh con?" },
  en: { exit: "Exit Edit", cancel: "Cancel", confirmDelete: "Confirm Delete", deleteWarning: "This node and all its descendants will be removed from the in-memory tree. Save graph.json only when you want to keep this change.", deleteTitle: "Delete node and descendants?" },
};

const validationMessages: Record<Language, Record<TreeValidationIssue["code"], string>> = {
  vi: { "invalid-id": "Mã nút không hợp lệ", "duplicate-id": "Mã nút trùng", "invalid-kind": "Loại nút không hợp lệ", "missing-label": "Thiếu nhãn VI hoặc EN", "missing-summary": "Thiếu tóm tắt VI hoặc EN", "missing-content": "Thiếu nội dung VI hoặc EN", "manual-coordinates": "Tọa độ thủ công không còn được hỗ trợ", "invalid-avatar": "URL ảnh đại diện không hợp lệ", "invalid-color": "Mã màu hex không hợp lệ", "incomplete-orbit-action": "Thao tác chưa đầy đủ", "duplicate-orbit-action": "Mã thao tác trùng", "incomplete-link": "Liên kết chưa đầy đủ", "invalid-root": "Nút gốc phải giữ mã và loại root" },
  en: { "invalid-id": "Invalid node ID", "duplicate-id": "Duplicate node ID", "invalid-kind": "Invalid node kind", "missing-label": "Missing VI or EN label", "missing-summary": "Missing VI or EN summary", "missing-content": "Missing VI or EN content", "manual-coordinates": "Manual coordinates are no longer supported", "invalid-avatar": "Invalid avatar URL", "invalid-color": "Invalid CSS hex color", "incomplete-orbit-action": "Incomplete orbit action", "duplicate-orbit-action": "Duplicate orbit action ID", "incomplete-link": "Incomplete link", "invalid-root": "The root ID and kind must remain root" },
};

function validationText(issue: TreeValidationIssue, language: Language): string {
  return `${validationMessages[language][issue.code]}: ${issue.id}`;
}

function errorText(error: unknown): string { return error instanceof Error ? error.message : String(error); }

function downloadJson(json: string) {
  const url = URL.createObjectURL(new Blob([json], { type: "application/json;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "graph.json";
  document.body.appendChild(link);
  try { link.click(); }
  finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

function copyWithTextarea(json: string): boolean {
  const previousFocus = document.activeElement;
  const field = document.createElement("textarea");
  field.value = json;
  field.style.position = "fixed";
  field.style.opacity = "0";
  document.body.appendChild(field);
  try {
    field.focus();
    field.select();
    return document.execCommand("copy");
  } finally {
    field.remove();
    if (previousFocus instanceof HTMLElement) previousFocus.focus({ preventScroll: true });
  }
}

function TagField({ node, label, onChange }: { node: PortfolioTreeNode; label: string; onChange: (tags: string[]) => void }) {
  const [draft, setDraft] = useState((node.tags ?? []).join(", "));
  return <label>{label}<input value={draft} onChange={(event) => {
    const value = event.target.value;
    setDraft(value);
    onChange(value.split(",").map((tag) => tag.trim()).filter(Boolean));
  }} /></label>;
}

export default function TreeEditor({ tree, node, path, pendingDeleteNode, language, editMode, onMode, onClose, onSelect, onPatch, onRename, onAddChild, onRequestDelete, onConfirmDelete, onCancelDelete }: TreeEditorProps) {
  const [handle, setHandle] = useState<FileSystemFileHandle | null>(null);
  const [permission, setPermission] = useState<PermissionState | null>(null);
  const [status, setStatus] = useState("");
  const [draftId, setDraftId] = useState(node?.id ?? "");
  const restorePromiseRef = useRef<Promise<FileSystemFileHandle | null>>(Promise.resolve(null));
  const languageRef = useRef(language);
  languageRef.current = language;
  const c = labels[language];
  const a = authoringLabels[language];

  useEffect(() => setDraftId(node?.id ?? ""), [node?.id]);
  useEffect(() => {
    let mounted = true;
    restorePromiseRef.current = (async () => {
      try {
        const stored = await readStoredGraphHandle();
        if (!stored) return null;
        const state = await (stored as WritableHandle).queryPermission?.({ mode: "readwrite" }) ?? "prompt";
        if (state === "denied") {
          if (mounted) setStatus(labels[languageRef.current].permissionDenied);
          await clearStoredGraphHandle();
          return null;
        }
        if (mounted) { setHandle(stored); setPermission(state); }
        return stored;
      } catch { return null; }
    })();
    return () => { mounted = false; };
  }, []);

  function validJson(): string | null {
    const validation = validateTreeForSave(tree);
    if (validation) { setStatus(validationText(validation, language)); return null; }
    return JSON.stringify(tree, null, 2) + "\n";
  }

  async function linkFile() {
    if (handle && permission === "prompt") {
      try {
        const state = await (handle as WritableHandle).requestPermission?.({ mode: "readwrite" }) ?? "denied";
        setPermission(state);
        if (state === "granted") setStatus(`${c.linked}: ${handle.name}`);
        else {
          setHandle(null);
          setStatus(c.permissionDenied);
          try { await clearStoredGraphHandle(); } catch { /* The explicit picker remains available. */ }
        }
      } catch (error) { setStatus(errorText(error)); }
      return;
    }
    const picker = (window as PickerWindow).showOpenFilePicker;
    if (!picker) { setStatus(c.pickerMissing); return; }
    try {
      const [chosen] = await picker.call(window, { types: [{ description: "JSON", accept: { "application/json": [".json"] } }] });
      if (chosen?.name !== "graph.json") { setStatus(c.invalidFile); return; }
      setHandle(chosen);
      const state = await (chosen as WritableHandle).queryPermission?.({ mode: "readwrite" }) ?? "granted";
      if (state === "denied") { setHandle(null); setStatus(c.permissionDenied); return; }
      setPermission(state);
      setStatus(`${c.linked}: ${chosen.name}`);
      try { await storeGraphHandle(chosen); }
      catch { setStatus(`${c.linked}: ${chosen.name}. ${c.handleNotStored}`); }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setStatus(`${c.pickerMissing} ${errorText(error)}`);
    }
  }

  async function save() {
    const json = validJson();
    if (json === null) return;
    const linked = handle ?? await restorePromiseRef.current;
    if (!linked) { download(json); return; }
    try {
      const writableHandle = linked as WritableHandle;
      let state = handle === linked && permission === "prompt" ? "prompt" : (await writableHandle.queryPermission?.({ mode: "readwrite" }) ?? "granted");
      if (state === "prompt") state = await writableHandle.requestPermission?.({ mode: "readwrite" }) ?? "denied";
      setPermission(state);
      if (state === "denied") {
        setHandle(null);
        try { await clearStoredGraphHandle(); } catch { /* Saving can still download. */ }
        downloadJson(json);
        setStatus(`${c.permissionDenied} ${c.downloaded}`);
        return;
      }
      const writable = await linked.createWritable();
      await writable.write(json);
      await writable.close();
      setStatus(c.saved);
    } catch (error) {
      try { downloadJson(json); setStatus(`${c.writeFailed} ${c.downloaded}`); }
      catch (downloadError) { setStatus(`${errorText(error)}; ${errorText(downloadError)}`); }
    }
  }

  function download(json?: string) {
    const content = json ?? validJson();
    if (content === null) return;
    try { downloadJson(content); setStatus(c.downloaded); }
    catch (error) { setStatus(errorText(error)); }
  }

  async function copyJson() {
    const json = validJson();
    if (json === null) return;
    if (navigator.clipboard?.writeText) {
      try { await navigator.clipboard.writeText(json); setStatus(c.copied); return; }
      catch { /* Fall back when clipboard permission is denied. */ }
    }
    try {
      setStatus(copyWithTextarea(json) ? c.copied : c.copyFailed);
    } catch { setStatus(c.copyFailed); }
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && pendingDeleteNode) { event.preventDefault(); onCancelDelete(); return; }
      if (pendingDeleteNode) return;
      if (event.key.toLowerCase() === "s" && (event.ctrlKey || event.metaKey) && editMode) {
        event.preventDefault();
        const focused = document.activeElement;
        if (focused instanceof HTMLElement && focused.closest(".tree-editor-fields")) {
          const reauthorize = handle && permission === "prompt" ? (handle as WritableHandle).requestPermission?.({ mode: "readwrite" }) : null;
          if (reauthorize) void reauthorize.then(setPermission).catch(() => setPermission("denied")).finally(() => {
            focused.blur();
            window.setTimeout(() => document.querySelector<HTMLButtonElement>("[data-tree-editor-save]")?.click(), 0);
          });
          else {
            focused.blur();
            window.setTimeout(() => document.querySelector<HTMLButtonElement>("[data-tree-editor-save]")?.click(), 0);
          }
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

  function setOrbitAction(index: number, patch: Partial<PortfolioOrbitAction>) {
    if (!node) return;
    onPatch(node.id, { orbitActions: (node.orbitActions ?? []).map((action, current) => current === index ? { ...action, ...patch } : action) });
  }

  function addOrbitAction() {
    if (!node) return;
    let id = "action", suffix = 2;
    while (node.orbitActions?.some((action) => action.id === id)) id = `action-${suffix++}`;
    onPatch(node.id, { orbitActions: [...(node.orbitActions ?? []), { id, label: { vi: "Chi tiết", en: "Inspect" }, icon: "info", actionType: "inspect" }] });
  }

  function commitId() {
    if (!node || draftId === node.id) return;
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(draftId)) { setStatus(c.invalidId); setDraftId(node.id); return; }
    const error = onRename(node.id, draftId);
    if (error) { setStatus(`${c.duplicateId}: ${draftId}`); setDraftId(node.id); }
    else setStatus("");
  }

  return <>
    <button className={`tree-edit-toggle ${editMode ? "active" : ""}`} onClick={() => onMode(!editMode)} aria-pressed={editMode}>{c.toggle}</button>
    {editMode && <div className="tree-editor-toolbar" role="toolbar" aria-label={c.toggle}>
      <button onClick={() => void linkFile()}>{c.link}</button>
      <button data-tree-editor-save onClick={() => void save()}>{c.save}</button>
      <button onClick={() => download()}>{c.download}</button>
      <button onClick={() => void copyJson()}>{c.copy}</button>
      <button onClick={() => onMode(false)}>{a.exit}</button>
      {handle && <small className="tree-editor-handle">{permission === "prompt" ? c.linkedReady : `${c.linked}: ${handle.name}`}</small>}
      {status && <span className="tree-editor-status" role="status">{status}</span>}
    </div>}
    {editMode && node && <TreeInspector node={node} path={path} language={language} onClose={onClose} onSelect={onSelect} onColorChange={(color) => onPatch(node.id, { color })} editContent={<div className="tree-editor-fields" key={node.id}>
        <div className="tree-editor-actions"><button className="tree-editor-add" onClick={() => onAddChild(node.id)}>{c.add}</button>{node.id !== "root" && <button className="tree-editor-delete" onClick={() => onRequestDelete(node.id)}>{c.delete}</button>}</div>
        <label>{c.id}<input value={draftId} disabled={node.id === "root"} onChange={(event) => setDraftId(event.target.value)} onBlur={commitId} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} /></label>
        <label>{c.kind}<select value={node.kind} disabled={node.id === "root"} onChange={(event) => onPatch(node.id, { kind: event.target.value as PortfolioTreeNodeKind })}><option value="category">{language === "vi" ? "Danh mục" : "Category"}</option><option value="branch">{language === "vi" ? "Nhánh" : "Branch"}</option><option value="leaf">{language === "vi" ? "Lá" : "Leaf"}</option>{node.id === "root" && <option value="root">{language === "vi" ? "Gốc" : "Root"}</option>}</select></label>
        {(["label", "summary", "content"] as const).map((field) => <fieldset key={field}><legend>{field === "label" ? c.label : field === "summary" ? c.summary : c.content}</legend>
          {(["vi", "en"] as const).map((locale) => <label key={locale}>{c[locale]}{field === "content" ? <textarea rows={5} value={node[field]?.[locale] ?? ""} onChange={(event) => setLocalized(field, locale, event.target.value)} /> : <input value={node[field]?.[locale] ?? ""} onChange={(event) => setLocalized(field, locale, event.target.value)} />}</label>)}
        </fieldset>)}
        <TagField key={node.id} node={node} label={c.tags} onChange={(tags) => onPatch(node.id, { tags })} />
        <label>{c.avatar}<input type="url" value={node.avatarUrl ?? ""} onChange={(event) => onPatch(node.id, { avatarUrl: event.target.value || undefined })} /></label>
        <fieldset><legend>{c.links}</legend>{(node.links ?? []).map((link, index) => <div className="tree-editor-link" key={index}>
          <label>{c.vi}<input value={link.label.vi} onChange={(event) => setLink(index, { label: { ...link.label, vi: event.target.value } })} /></label>
          <label>{c.en}<input value={link.label.en} onChange={(event) => setLink(index, { label: { ...link.label, en: event.target.value } })} /></label>
          <label>{c.url}<input type="url" value={link.url} onChange={(event) => setLink(index, { url: event.target.value })} /></label>
          <label>{c.avatar}<input type="url" value={link.avatarUrl ?? ""} onChange={(event) => setLink(index, { avatarUrl: event.target.value || undefined })} /></label>
          <button onClick={() => onPatch(node.id, { links: node.links?.filter((_, current) => current !== index) })}>{c.removeLink}</button>
        </div>)}<button onClick={() => onPatch(node.id, { links: [...(node.links ?? []), { label: { vi: "", en: "" }, url: "" }] })}>{c.addLink}</button></fieldset>
        <fieldset><legend>{c.actions}</legend>{(node.orbitActions ?? []).map((action, index) => <div className="tree-editor-link" key={index}>
          <label>{c.actionId}<input value={action.id} onChange={(event) => setOrbitAction(index, { id: event.target.value })} /></label>
          <label>{c.vi}<input value={action.label.vi} onChange={(event) => setOrbitAction(index, { label: { ...action.label, vi: event.target.value } })} /></label>
          <label>{c.en}<input value={action.label.en} onChange={(event) => setOrbitAction(index, { label: { ...action.label, en: event.target.value } })} /></label>
          <label>{c.actionIcon}<input value={action.icon} onChange={(event) => setOrbitAction(index, { icon: event.target.value })} /></label>
          <label>{c.actionType}<select value={action.actionType ?? (action.url ? "link" : "inspect")} onChange={(event) => setOrbitAction(index, { actionType: event.target.value as "link" | "inspect", url: event.target.value === "inspect" ? undefined : action.url })}><option value="inspect">{c.actionInspect}</option><option value="link">{c.actionLink}</option></select></label>
          {(action.actionType === "link" || (!action.actionType && action.url)) && <label>{c.url}<input type="url" value={action.url ?? ""} onChange={(event) => setOrbitAction(index, { url: event.target.value })} /></label>}
          <button onClick={() => onPatch(node.id, { orbitActions: node.orbitActions?.filter((_, current) => current !== index) })}>{c.removeAction}</button>
        </div>)}<button onClick={addOrbitAction}>{c.addAction}</button></fieldset>
      </div>} />}
    {editMode && pendingDeleteNode && <div className="tree-delete-backdrop" onMouseDown={onCancelDelete}>
      <div className="tree-delete-dialog" role="alertdialog" aria-modal="true" aria-labelledby="tree-delete-title" aria-describedby="tree-delete-description" onMouseDown={(event) => event.stopPropagation()}>
        <span className="tree-delete-kicker">{c.delete}</span>
        <h2 id="tree-delete-title">{a.deleteTitle}</h2>
        <p><strong>{pendingDeleteNode.label[language]}</strong></p>
        <p id="tree-delete-description">{a.deleteWarning}</p>
        <div className="tree-delete-actions"><button autoFocus onClick={onCancelDelete}>{a.cancel}</button><button className="tree-delete-confirm" onClick={onConfirmDelete}>{a.confirmDelete}</button></div>
      </div>
    </div>}
  </>;
}
