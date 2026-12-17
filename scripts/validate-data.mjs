import { readFileSync } from "node:fs";
import dynamicIconImports from "lucide-react/dynamicIconImports.js";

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
const lucideNames = new Set(Object.keys(dynamicIconImports).flatMap((name) => [
  name,
  name.split("-").map((part) => part[0].toUpperCase() + part.slice(1)).join(""),
]));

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
  if (node.icon !== undefined && (typeof node.icon !== "string" || !lucideNames.has(node.icon))) {
    errors.push(`${path}.icon must be a lucide-react PascalCase or kebab-case icon name`);
  }
  if (node.iconColor !== undefined && (typeof node.iconColor !== "string" || !node.iconColor.trim())) {
    errors.push(`${path}.iconColor must be a non-empty CSS color string`);
  }
  if (typeof node.id === "string" && node.id.trim()) {
    const previous = treeNodeIds.get(node.id);
    if (previous) errors.push(`${path}.id duplicates tree node ID ${JSON.stringify(node.id)} from ${previous}`);
    else treeNodeIds.set(node.id, `${path}.id`);
  }
  if (node.children !== undefined) array(node.children, `${path}.children`, validateTreeNode);
}

if (tree === null) {
  if (!errors.some((error) => error.startsWith("src/data/graph.json:"))) errors.push("graph must contain a tree node object");
} else {
  validateTreeNode(tree, "graph");
}

if (errors.length) {
  for (const error of [...new Set(errors)]) console.error(`Data validation: ${error}`);
  process.exitCode = 1;
} else {
  console.log(`Data valid: ${treeNodeIds.size} unique tree nodes and ${nodeIds.size} legacy graph nodes.`);
}
