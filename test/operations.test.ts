import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  EXCLUSIONS,
  OPERATIONS,
  SOURCE_COMMIT,
  SOURCE_VERSION,
  toolNames,
} from "../src/operations.js";

interface InventoryFile {
  path: string;
  sha256: string;
}

interface InventoryRoute {
  method: string;
  path: string;
  operationId: string;
}

interface Inventory {
  project: string;
  version: string;
  license: string;
  commit: string;
  tag: string;
  tagObject: string;
  sourceSha256: string;
  routeTreeSha256: string;
  files: InventoryFile[];
  routes: InventoryRoute[];
}

function loadInventory(): Inventory {
  return JSON.parse(
    readFileSync(new URL("../spec/api-inventory.json", import.meta.url), "utf8"),
  ) as Inventory;
}

function treeHash(files: InventoryFile[], routes: InventoryRoute[]): string {
  const lines = [
    ...files.map((file) => `${file.path} ${file.sha256}`),
    ...routes.map((route) => `${route.method} ${route.path} ${route.operationId}`),
  ];
  return createHash("sha256")
    .update(`${lines.join("\n")}\n`)
    .digest("hex");
}

describe("Kapowarr inventory", () => {
  const inventory = loadInventory();

  it("pins Casvt/Kapowarr V1.3.2 GPL-3.0 and a self-consistent route tree", () => {
    expect(inventory.project).toBe("Casvt/Kapowarr");
    expect(inventory.version).toBe("1.3.2");
    expect(inventory.license).toBe("GPL-3.0-only");
    expect(inventory.commit).toBe("c191dda6617929c81292483a8cc07f631111dae2");
    expect(inventory.tag).toBe("V1.3.2");
    expect(inventory.tagObject).toBe("d0d71168b3ab132429ad00138420820e491f13cb");
    expect(SOURCE_VERSION).toBe("1.3.2");
    expect(SOURCE_COMMIT).toBe(inventory.commit);
    expect(inventory.routeTreeSha256).toBe(treeHash(inventory.files, inventory.routes));
    expect(inventory.files[0]?.sha256).toBe(inventory.sourceSha256);
    expect(inventory.routes).toHaveLength(116);
    expect(OPERATIONS).toHaveLength(88);
    expect(EXCLUSIONS).toHaveLength(28);
  });

  it("maps or excludes every route once and publishes the tool set", () => {
    const mapped = new Set(OPERATIONS.map((row) => `${row.method} ${row.path}`));
    const excluded = new Set(EXCLUSIONS.map((row) => `${row.method} ${row.path}`));
    expect(mapped.size).toBe(OPERATIONS.length);
    expect(excluded.size).toBe(EXCLUSIONS.length);
    for (const route of inventory.routes) {
      const key = `${route.method} ${route.path}`;
      const inMap = mapped.has(key);
      const inEx = excluded.has(key);
      expect(inMap || inEx, key).toBe(true);
      expect(inMap && inEx, key).toBe(false);
    }
    expect(toolNames()).toEqual([
      "kapowarr_blocklist",
      "kapowarr_clients",
      "kapowarr_editor",
      "kapowarr_files",
      "kapowarr_folders",
      "kapowarr_indexers",
      "kapowarr_issues",
      "kapowarr_library",
      "kapowarr_mappings",
      "kapowarr_queue",
      "kapowarr_settings",
      "kapowarr_system",
      "kapowarr_tasks",
      "kapowarr_volumes",
    ]);
    const writes = OPERATIONS.filter((operation) => operation.write);
    expect(writes.length).toBeGreaterThan(30);
    expect(writes.every((operation) => operation.warnings.length > 0)).toBe(true);
  });
});
