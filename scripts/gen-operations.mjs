#!/usr/bin/env node
/**
 * Generate kapowarr.routes.json and src/operations.ts from spec/api-inventory.json.
 * Facts are method and path from Casvt/Kapowarr V1.3.2. Upstream files are not copied.
 *
 *   node scripts/gen-operations.mjs
 *   node scripts/gen-operations.mjs --check
 *   node scripts/gen-operations.mjs --source-root /path/to/Kapowarr --check
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  FILES,
  PINNED_COMMIT,
  PINNED_LICENSE,
  PINNED_TAG,
  PINNED_TAG_OBJECT,
  PINNED_VERSION,
  excludeFromEntries,
  mapFromEntries,
  routesFromEntries,
} from "./route-facts.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const specPath = join(root, "spec", "api-inventory.json");
const routesPath = join(root, "kapowarr.routes.json");
const outPath = join(root, "src", "operations.ts");

const WRITE_GATE =
  "Requires confirm true and KAPOWARR_ALLOW_WRITES=true. Otherwise this is a dry-run preview and no HTTP write is sent.";

const MAP = mapFromEntries();
const EXCLUDE = excludeFromEntries();

function treeHash(files, routes) {
  const lines = [
    ...files.map((file) => `${file.path} ${file.sha256}`),
    ...routes.map((route) => `${route.method} ${route.path} ${route.operationId}`),
  ];
  return createHash("sha256")
    .update(`${lines.join("\n")}\n`)
    .digest("hex");
}

function expectedInventory() {
  const routes = routesFromEntries();
  const hashed = treeHash(FILES, routes);
  return {
    project: "Casvt/Kapowarr",
    version: PINNED_VERSION,
    license: PINNED_LICENSE,
    commit: PINNED_COMMIT,
    tag: PINNED_TAG,
    tagObject: PINNED_TAG_OBJECT,
    root: "frontend/api.py",
    sourceSha256: FILES[0].sha256,
    routeTreeSha256: hashed,
    extractor:
      "Hand-written route facts from Casvt/Kapowarr V1.3.2 (method, path, our one-line summary). Purposes are original. Upstream source, docs, and response schemas are not copied into this package. scripts/gen-operations.mjs maps or excludes every inventory route.",
    files: FILES,
    routes,
  };
}

function loadInventory() {
  const inventory = JSON.parse(readFileSync(specPath, "utf8"));
  const expected = expectedInventory();
  if (inventory.version !== PINNED_VERSION) {
    throw new Error(`Inventory version ${inventory.version} != ${PINNED_VERSION}`);
  }
  if (inventory.license !== PINNED_LICENSE) {
    throw new Error(`Inventory license ${inventory.license} != ${PINNED_LICENSE}`);
  }
  if (inventory.commit !== PINNED_COMMIT) {
    throw new Error(`Inventory commit ${inventory.commit} != ${PINNED_COMMIT}`);
  }
  if (inventory.tag !== PINNED_TAG) {
    throw new Error(`Inventory tag ${inventory.tag} != ${PINNED_TAG}`);
  }
  if (inventory.tagObject !== PINNED_TAG_OBJECT) {
    throw new Error(`Inventory tag object ${inventory.tagObject} != ${PINNED_TAG_OBJECT}`);
  }
  const hashed = treeHash(inventory.files, inventory.routes);
  if (inventory.routeTreeSha256 !== hashed) {
    throw new Error(
      `routeTreeSha256 mismatch. Inventory has ${inventory.routeTreeSha256}, computed ${hashed}.`,
    );
  }
  if (inventory.files[0]?.sha256 !== inventory.sourceSha256) {
    throw new Error("sourceSha256 does not match the pinned frontend/api.py hash.");
  }
  if (JSON.stringify(inventory.routes) !== JSON.stringify(expected.routes)) {
    throw new Error("spec/api-inventory.json routes do not match scripts/route-facts.mjs.");
  }
  if (inventory.routeTreeSha256 !== expected.routeTreeSha256) {
    throw new Error("routeTreeSha256 does not match scripts/route-facts.mjs.");
  }
  const mapped = inventory.routes.filter((route) => MAP[`${route.method} ${route.path}`]).length;
  const excluded = inventory.routes.filter(
    (route) => EXCLUDE[`${route.method} ${route.path}`],
  ).length;
  if (mapped !== 88 || excluded !== 28 || inventory.routes.length !== 116) {
    throw new Error(
      `Expected 88 mapped, 28 excluded, 116 routes. Found ${mapped} mapped, ${excluded} excluded, ${inventory.routes.length} routes.`,
    );
  }
  return inventory;
}

function verifySource(inventory, sourceRoot) {
  for (const file of inventory.files) {
    const bytes = readFileSync(join(sourceRoot, file.path));
    const digest = createHash("sha256").update(bytes).digest("hex");
    if (digest !== file.sha256) throw new Error(`sha256 mismatch for ${file.path}`);
  }
}

function buildRow(operation, mapped) {
  const path = mapped.path ?? [];
  const query = mapped.query ?? [];
  const body = mapped.body ?? [];
  const fields = [
    ...path.map((field) => ({ ...field, in: "path" })),
    ...query.map((field) => ({ ...field, in: "query" })),
  ];
  const warning = mapped.write ? `${operation.summary} ${WRITE_GATE}` : undefined;
  return {
    method: operation.method,
    path: operation.path,
    routeId: operation.operationId,
    operationId: operation.operationId,
    tool: mapped.tool,
    action: mapped.action,
    write: mapped.write,
    destructive: mapped.destructive,
    kind: "json",
    summary: operation.summary,
    pathParams: path.map((field) => field.name),
    queryParams: query.map((field) => field.name),
    fields,
    bodyFields: body.map((field) => ({
      name: field.name,
      type: field.type,
      required: field.required,
    })),
    warnings: warning === undefined ? [] : [warning],
  };
}

function planOperations(operations) {
  for (const key of Object.keys(MAP)) {
    if (!operations.some((item) => `${item.method} ${item.path}` === key)) {
      throw new Error(`Mapped route is not in the inventory: ${key}`);
    }
  }
  const rows = [];
  const exclusions = [];
  const pairs = new Set();
  const ids = new Set();
  const missing = [];
  for (const operation of operations) {
    if (ids.has(operation.operationId)) throw new Error(`Duplicate id ${operation.operationId}`);
    ids.add(operation.operationId);
    const key = `${operation.method} ${operation.path}`;
    const mapped = MAP[key];
    if (mapped !== undefined) {
      if (!/^kapowarr_[a-z0-9_]+$/.test(mapped.tool)) {
        throw new Error(`Bad tool name ${mapped.tool}`);
      }
      const pair = `${mapped.tool}:${mapped.action}`;
      if (pairs.has(pair)) throw new Error(`Duplicate tool action ${pair}`);
      pairs.add(pair);
      rows.push(buildRow(operation, mapped));
      continue;
    }
    const reason = EXCLUDE[key];
    if (reason === undefined) {
      missing.push(key);
      continue;
    }
    if (reason.length < 20) throw new Error(`Exclusion reason too short for ${key}`);
    exclusions.push({
      method: operation.method,
      path: operation.path,
      routeId: operation.operationId,
      operationId: operation.operationId,
      reason,
    });
  }
  if (missing.length > 0) {
    throw new Error(`Unmapped Kapowarr operations (map or exclude each): ${missing.join(", ")}`);
  }
  return { rows, exclusions };
}

function tsString(value) {
  return JSON.stringify(value);
}

function emitObjectList(items, indent) {
  if (items.length === 0) return "[]";
  if (items.length === 1) return `[${items[0]}]`;
  const inner = indent + "  ";
  return `[\n${items.map((item) => `${inner}${item}`).join(",\n")},\n${indent}]`;
}

function emitFields(fields, withIn, indent) {
  const items = fields.map((field) => {
    const loc = withIn && field.in !== undefined ? `, in: ${tsString(field.in)}` : "";
    return `{ name: ${tsString(field.name)}, type: ${tsString(field.type)}, required: ${field.required}${loc} }`;
  });
  return emitObjectList(items, indent);
}

function emitRow(row) {
  const warningItems = row.warnings.map((item) => tsString(item));
  const oneLineWarnings = `[${warningItems.join(", ")}]`;
  const warnings =
    warningItems.length === 0
      ? "[]"
      : oneLineWarnings.length <= 80
        ? oneLineWarnings
        : `[\n      ${warningItems.join(",\n      ")},\n    ]`;
  return `  row(${tsString(row.method)}, ${tsString(row.path)}, ${tsString(row.tool)}, {
    action: ${tsString(row.action)},
    routeId: ${tsString(row.routeId)},
    operationId: ${tsString(row.operationId)},
    write: ${row.write},
    destructive: ${row.destructive},
    kind: ${tsString(row.kind)},
    summary: ${tsString(row.summary)},
    pathParams: [${row.pathParams.map((name) => tsString(name)).join(", ")}],
    queryParams: [${row.queryParams.map((name) => tsString(name)).join(", ")}],
    fields: ${emitFields(row.fields, true, "    ")},
    bodyFields: ${emitFields(row.bodyFields, false, "    ")},
    warnings: ${warnings},
  })`;
}

function emitExclusions(exclusions) {
  if (exclusions.length === 0) return "";
  return exclusions
    .map(
      (row) => `  {
    method: ${tsString(row.method)},
    path: ${tsString(row.path)},
    routeId: ${tsString(row.routeId)},
    operationId: ${tsString(row.operationId)},
    reason:
      ${tsString(row.reason)},
  }`,
    )
    .join(",\n");
}

function emitOperations(rows, exclusions) {
  return `/** Generated by scripts/gen-operations.mjs from Casvt/Kapowarr V1.3.2 spec/api-inventory.json. Do not edit by hand. */

import { ConnectorError } from "./errors.js";

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" | "ANY";
export type ResponseKind = "json";

export interface FieldSchema {
  readonly name: string;
  readonly type: string;
  readonly required: boolean;
  readonly in?: "path" | "query";
}

export interface Operation {
  readonly method: HttpMethod;
  readonly path: string;
  readonly routeId: string;
  readonly tool: string;
  readonly action: string;
  readonly operationId: string;
  readonly write: boolean;
  readonly destructive: boolean;
  readonly kind: ResponseKind;
  readonly summary: string;
  readonly pathParams: readonly string[];
  readonly queryParams: readonly string[];
  readonly fields: readonly FieldSchema[];
  readonly bodyFields: readonly FieldSchema[];
  readonly warnings: readonly string[];
}

export interface ExcludedOperation {
  readonly method: HttpMethod;
  readonly path: string;
  readonly routeId: string;
  readonly operationId: string;
  readonly reason: string;
}

function row(
  method: HttpMethod,
  path: string,
  tool: string,
  options: {
    action: string;
    routeId: string;
    operationId: string;
    write: boolean;
    destructive: boolean;
    kind: ResponseKind;
    summary: string;
    pathParams: readonly string[];
    queryParams: readonly string[];
    fields: readonly FieldSchema[];
    bodyFields: readonly FieldSchema[];
    warnings: readonly string[];
  },
): Operation {
  return {
    method,
    path,
    tool,
    action: options.action,
    routeId: options.routeId,
    operationId: options.operationId,
    write: options.write,
    destructive: options.destructive,
    kind: options.kind,
    summary: options.summary,
    pathParams: options.pathParams,
    queryParams: options.queryParams,
    fields: options.fields,
    bodyFields: options.bodyFields,
    warnings: options.warnings,
  };
}

export const SOURCE_VERSION = ${tsString(PINNED_VERSION)};
export const SOURCE_COMMIT = ${tsString(PINNED_COMMIT)};

export const OPERATIONS: readonly Operation[] = [
${rows.map((item) => emitRow(item)).join(",\n")},
];

export const EXCLUSIONS: readonly ExcludedOperation[] = [
${emitExclusions(exclusions)},
];

export function toolNames(): string[] {
  return [...new Set(OPERATIONS.map((operation) => operation.tool))].sort();
}

export function operationsForTool(name: string): Operation[] {
  return OPERATIONS.filter((operation) => operation.tool === name);
}

export function requireOp(tool: string, action: string): Operation {
  const found = OPERATIONS.find(
    (operation) => operation.tool === tool && operation.action === action,
  );
  if (found === undefined) {
    throw new ConnectorError("input", \`Unknown Kapowarr operation \${tool} \${action}.\`);
  }
  return found;
}
`;
}

function catalog(inventory, plan) {
  return {
    source: {
      project: inventory.project,
      version: inventory.version,
      license: inventory.license,
      commit: inventory.commit,
      tag: inventory.tag,
      tagObject: inventory.tagObject,
      root: inventory.root,
      sourceSha256: inventory.sourceSha256,
      routeTreeSha256: inventory.routeTreeSha256,
      files: inventory.files,
    },
    operations: inventory.routes.map((operation) => {
      const rowItem = plan.rows.find((item) => item.routeId === operation.operationId);
      const excluded = plan.exclusions.find((item) => item.operationId === operation.operationId);
      if (rowItem !== undefined) {
        return {
          method: operation.method,
          path: operation.path,
          operationId: operation.operationId,
          sourceFile: operation.sourceFile,
          spec: operation.spec === true,
          exclude: false,
          tool: rowItem.tool,
          action: rowItem.action,
          write: rowItem.write,
          destructive: rowItem.destructive,
          summary: rowItem.summary,
        };
      }
      if (excluded !== undefined) {
        return {
          method: operation.method,
          path: operation.path,
          operationId: operation.operationId,
          sourceFile: operation.sourceFile,
          spec: operation.spec === true,
          exclude: true,
          reason: excluded.reason,
        };
      }
      throw new Error(`Missing plan for ${operation.operationId}`);
    }),
  };
}

function readFlag(flag) {
  const index = process.argv.indexOf(flag);
  if (index === -1) return undefined;
  const value = process.argv[index + 1];
  if (value === undefined || value.startsWith("--")) throw new Error(`${flag} needs a value`);
  return value;
}

function formatText(text, filepath) {
  const bin = join(root, "node_modules", "prettier", "bin", "prettier.cjs");
  const result = spawnSync(process.execPath, [bin, "--stdin-filepath", filepath], {
    input: text,
    encoding: "utf8",
  });
  if (result.status !== 0) {
    throw new Error(result.stderr || "prettier failed");
  }
  return result.stdout;
}

function main() {
  const check = process.argv.includes("--check");
  const sourceRoot = readFlag("--source-root");
  if (!check) {
    const document = expectedInventory();
    writeFileSync(specPath, `${JSON.stringify(document, null, 2)}\n`);
  }
  const inventory = loadInventory();
  if (sourceRoot !== undefined) verifySource(inventory, sourceRoot);
  const plan = planOperations(inventory.routes);
  const operationsText = formatText(emitOperations(plan.rows, plan.exclusions), outPath);
  const catalogJson = formatText(
    `${JSON.stringify(catalog(inventory, plan), null, 2)}\n`,
    routesPath,
  );
  const summary = `${plan.rows.length} mapped routes, ${plan.exclusions.length} excluded routes, ${plan.rows.length} registry actions\n`;
  if (check) {
    const currentOps = readFileSync(outPath, "utf8");
    const currentRoutes = readFileSync(routesPath, "utf8");
    if (currentOps !== operationsText || currentRoutes !== catalogJson) {
      throw new Error(
        "Generated operations are stale. Run node scripts/gen-operations.mjs and commit the result.",
      );
    }
    process.stderr.write(summary);
    return;
  }
  writeFileSync(outPath, operationsText);
  writeFileSync(routesPath, catalogJson);
  process.stderr.write(summary);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  try {
    main();
  } catch (error) {
    const message = error instanceof Error ? error.message : "generator failed";
    process.stderr.write(`${message}\n`);
    process.exit(1);
  }
}
