import { readFileSync } from "node:fs";

const errors = [];

function readJson(path) {
  try {
    return JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"));
  } catch (error) {
    errors.push(`${path}: ${error.message}`);
    return null;
  }
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function requiredText(value, path) {
  if (typeof value !== "string" || !value.trim()) errors.push(`${path} must be a non-empty string`);
}

function localized(value, path) {
  if (!isRecord(value)) {
    errors.push(`${path} must be an object with vi and en text`);
    return;
  }
  requiredText(value.vi, `${path}.vi`);
  requiredText(value.en, `${path}.en`);
}

function array(value, path, validateItem) {
  if (!Array.isArray(value)) {
    errors.push(`${path} must be an array`);
    return;
  }
  value.forEach((item, index) => validateItem(item, `${path}[${index}]`));
}

function validateLinks(value, path) {
  array(value, path, (link, itemPath) => {
    if (!isRecord(link)) { errors.push(`${itemPath} must be an object`); return; }
    requiredText(link.label, `${itemPath}.label`);
    requiredText(link.url, `${itemPath}.url`);
  });
}

function validateAllLocalizedObjects(value, path) {
  if (Array.isArray(value)) {
    value.forEach((item, index) => validateAllLocalizedObjects(item, `${path}[${index}]`));
  } else if (isRecord(value)) {
    if ("vi" in value || "en" in value) localized(value, path);
    for (const [key, item] of Object.entries(value)) validateAllLocalizedObjects(item, `${path}.${key}`);
  }
}

const profile = readJson("src/shared/data/profile.json");
const projects = readJson("src/shared/data/projects.json");
const tree = readJson("src/data/graph.json");
const nodeIds = new Map();
const technologyIds = new Map();
const treeNodeIds = new Map();

function registerNode(id, path) {
  if (typeof id !== "string" || !id.trim()) return;
  const previous = nodeIds.get(id);
  if (previous) errors.push(`${path} duplicates node ID ${JSON.stringify(id)} from ${previous}`);
  else nodeIds.set(id, path);
}

if (!isRecord(profile)) {
  if (profile !== null) errors.push("profile.json must contain an object");
} else {
  requiredText(profile.id, "profile.id");
  registerNode(profile.id, "profile.id");
  requiredText(profile.name, "profile.name");
  requiredText(profile.initials, "profile.initials");
  localized(profile.role, "profile.role");
  localized(profile.location, "profile.location");
  localized(profile.bio, "profile.bio");
  validateLinks(profile.socialLinks, "profile.socialLinks");
  array(profile.milestones, "profile.milestones", (item, path) => {
    if (!isRecord(item)) { errors.push(`${path} must be an object`); return; }
    requiredText(item.year, `${path}.year`);
    localized(item.title, `${path}.title`);
    localized(item.description, `${path}.description`);
  });
}

array(projects, "projects", (project, path) => {
  if (!isRecord(project)) { errors.push(`${path} must be an object`); return; }
  requiredText(project.id, `${path}.id`);
  registerNode(project.id, `${path}.id`);
  requiredText(project.name, `${path}.name`);
  requiredText(project.year, `${path}.year`);
  localized(project.category, `${path}.category`);
  localized(project.summary, `${path}.summary`);
  localized(project.description, `${path}.description`);
  if (!["live", "building", "archive"].includes(project.status)) errors.push(`${path}.status must be live, building, or archive`);
  validateLinks(project.links, `${path}.links`);
  array(project.tags, `${path}.tags`, (tag, tagPath) => {
    requiredText(tag, tagPath);
    if (typeof tag !== "string" || !tag.trim()) return;
    const id = `tech:${tag.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
    const previousTag = technologyIds.get(id);
    if (previousTag && previousTag !== tag) errors.push(`${tagPath} creates the same technology node ID as ${JSON.stringify(previousTag)}`);
    else technologyIds.set(id, tag);
  });
});

for (const [id, tag] of technologyIds) registerNode(id, `technology tag ${JSON.stringify(tag)}`);
if (profile !== null) validateAllLocalizedObjects(profile, "profile");
if (projects !== null) validateAllLocalizedObjects(projects, "projects");

function validateTreeNode(node, path) {
  if (!isRecord(node)) { errors.push(`${path} must be an object`); return; }
  requiredText(node.id, `${path}.id`);
  if (typeof node.id === "string" && node.id.trim()) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(node.id)) errors.push(`${path}.id must be a lowercase slug`);
    const previous = treeNodeIds.get(node.id);
    if (previous) errors.push(`${path}.id duplicates tree node ID ${JSON.stringify(node.id)} from ${previous}`);
    else treeNodeIds.set(node.id, `${path}.id`);
  }
  if (!["root", "category", "branch", "leaf"].includes(node.kind)) errors.push(`${path}.kind must be root, category, branch, or leaf`);
  localized(node.label, `${path}.label`);
  if (node.summary !== undefined) localized(node.summary, `${path}.summary`);
  if (node.content !== undefined) localized(node.content, `${path}.content`);
  if ("fx" in node || "fy" in node) errors.push(`${path} must not contain manual coordinates`);
  if (node.avatarUrl !== undefined) requiredText(node.avatarUrl, `${path}.avatarUrl`);
  if (node.tags !== undefined) array(node.tags, `${path}.tags`, requiredText);
  if (node.links !== undefined) array(node.links, `${path}.links`, (link, linkPath) => {
    if (!isRecord(link)) { errors.push(`${linkPath} must be an object`); return; }
    localized(link.label, `${linkPath}.label`);
    requiredText(link.url, `${linkPath}.url`);
  });
  if (node.socials !== undefined) array(node.socials, `${path}.socials`, (social, socialPath) => {
    if (!isRecord(social)) { errors.push(`${socialPath} must be an object`); return; }
    for (const key of ["id", "label", "url", "icon"]) requiredText(social[key], `${socialPath}.${key}`);
  });
  if (node.orbitActions !== undefined) {
    const actionIds = new Set();
    array(node.orbitActions, `${path}.orbitActions`, (action, actionPath) => {
      if (!isRecord(action)) { errors.push(`${actionPath} must be an object`); return; }
      requiredText(action.id, `${actionPath}.id`);
      if (typeof action.id === "string") {
        if (actionIds.has(action.id)) errors.push(`${actionPath}.id must be unique within the node`);
        actionIds.add(action.id);
      }
      localized(action.label, `${actionPath}.label`);
      requiredText(action.icon, `${actionPath}.icon`);
      if (action.actionType !== undefined && !["link", "inspect"].includes(action.actionType)) errors.push(`${actionPath}.actionType must be link or inspect`);
      if (action.actionType === "link" || action.url !== undefined) requiredText(action.url, `${actionPath}.url`);
    });
  }
  if (node.children !== undefined) array(node.children, `${path}.children`, validateTreeNode);
}

if (tree !== null) {
  validateTreeNode(tree, "graph");
  if (tree.id !== "root" || tree.kind !== "root") errors.push("graph must have a root node with id and kind set to root");
  validateAllLocalizedObjects(tree, "graph");
}

if (errors.length) {
  for (const error of [...new Set(errors)]) console.error(`Data validation: ${error}`);
  process.exitCode = 1;
} else {
  console.log(`Data valid: ${treeNodeIds.size} unique tree nodes and ${nodeIds.size} legacy graph nodes.`);
}
