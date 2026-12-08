import { describe, expect, it } from "vitest";
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { fillPath } from "../src/json.js";
import { OPERATIONS, toolNames, type Operation } from "../src/operations.js";
import { WRITES_DISABLED } from "../src/write-gate.js";
import { API_KEY, envelope, jsonFetch, jsonResponse, runtimeFor } from "./harness.js";
import { connectServer } from "./mcp.js";
import { readToolText } from "./result.js";

const WRITES = OPERATIONS.filter((operation) => operation.write);
const WRITE_TOOLS = new Set(WRITES.map((operation) => operation.tool));

function sample(type: string): unknown {
  switch (type) {
    case "int":
      return 1;
    case "bool":
      return false;
    case "string_list":
      return ["name"];
    case "int_list":
      return [1];
    case "raw_object":
      return { note: "x" };
    case "raw_list":
      return [{ filepath: "/library/a", id: 1 }];
    case "task_cmd":
      return "backup_db";
    case "library_sort":
      return "title";
    case "library_filter":
      return "wanted";
    case "credential_source":
      return "mega";
    default:
      return "value";
  }
}

function requiredArgs(operation: Operation): Record<string, unknown> {
  const args: Record<string, unknown> = { action: operation.action };
  for (const field of [...operation.fields, ...operation.bodyFields]) {
    if (!field.required) continue;
    args[field.name] = sample(field.type);
  }
  return args;
}

function pathOf(operation: Operation): string {
  const params: Record<string, string> = {};
  for (const name of operation.pathParams) params[name] = "1";
  return fillPath(operation.path, params);
}

async function withClient(
  fetchImpl: typeof fetch,
  extra: NodeJS.ProcessEnv,
  run: (client: Client) => Promise<void>,
): Promise<void> {
  const runtime = runtimeFor(fetchImpl, extra);
  const connected = await connectServer(runtime);
  try {
    await run(connected.client);
  } finally {
    await connected.close();
  }
}

async function call(
  client: Client,
  name: string,
  args: Record<string, unknown>,
): Promise<{ text: string; isError: boolean; json: Record<string, unknown> | null }> {
  const result = readToolText(await client.callTool({ name, arguments: args }));
  expect(result.text).not.toContain(API_KEY);
  expect(result.text).not.toContain(encodeURIComponent(API_KEY));
  if (result.isError) return { ...result, json: null };
  return { ...result, json: JSON.parse(result.text) as Record<string, unknown> };
}

describe("kapowarr tools", () => {
  it("publishes every tool and puts confirm only on tools that write", async () => {
    const { fetchImpl } = jsonFetch(() => envelope({ version: "1.3.2" }));
    await withClient(fetchImpl, {}, async (client) => {
      const listed = await client.listTools();
      const names = listed.tools.map((tool) => tool.name).sort();
      expect(names).toEqual(toolNames());
      expect(names).toHaveLength(14);
      for (const tool of listed.tools) {
        expect((tool.description ?? "").trim().length).toBeGreaterThan(40);
        const schema = JSON.stringify(tool.inputSchema);
        expect(schema).toContain("action");
        if (WRITE_TOOLS.has(tool.name)) expect(schema).toContain("confirm");
        else expect(schema).not.toContain("confirm");
      }
    });
  });

  it("reads about and rejects unknown fields, foreign fields, and the string true", async () => {
    const { fetchImpl, calls } = jsonFetch((captured) => {
      expect(captured.authorization).toBeNull();
      expect(captured.url).toContain("/api/system/about");
      expect(captured.url).toContain("api_key=");
      expect(captured.redirect).toBe("manual");
      return envelope({ version: "1.3.2", api_key: API_KEY });
    });
    await withClient(fetchImpl, { KAPOWARR_ALLOW_WRITES: "false" }, async (client) => {
      const about = await call(client, "kapowarr_system", { action: "about" });
      expect(about.isError).toBe(false);
      expect(about.json).toMatchObject({ version: "1.3.2", api_key: "[redacted]" });
      const unknown = await call(client, "kapowarr_system", { action: "about", extra: 1 });
      expect(unknown.isError).toBe(true);
      expect(unknown.text.toLowerCase()).toMatch(/input|unrecognized|invalid/);
      const foreign = await call(client, "kapowarr_volumes", { action: "list", folder: "/tmp" });
      expect(foreign.isError).toBe(true);
      expect(foreign.text).toContain("folder");
      const confirm = await call(client, "kapowarr_folders", {
        action: "add",
        folder: "/library",
        confirm: "true",
      });
      expect(confirm.isError).toBe(true);
      expect(confirm.text.toLowerCase()).toMatch(/confirm|boolean|invalid/);
      const onRead = await call(client, "kapowarr_system", { action: "about", confirm: true });
      expect(onRead.isError).toBe(true);
    });
    expect(calls).toHaveLength(1);
  });

  it("redacts returned credentials and an api_key query echoed in a note", async () => {
    const mega = "mega-password-value";
    const token = "client-api-token-99";
    const user = "mega-user-name";
    const { fetchImpl } = jsonFetch(() =>
      envelope({
        api_key: API_KEY,
        comicvine_api_key: "cv-secret-key-0123456789",
        password: mega,
        api_token: token,
        username: user,
        email: "reader@example.com",
        title: "Transmission",
        note: `http://127.0.0.1/api/settings?api_key=${encodeURIComponent(API_KEY)}`,
      }),
    );
    await withClient(fetchImpl, {}, async (client) => {
      const settings = await call(client, "kapowarr_settings", { action: "get" });
      expect(settings.isError).toBe(false);
      const text = settings.text;
      expect(text).not.toContain(mega);
      expect(text).not.toContain(token);
      expect(text).not.toContain(user);
      expect(text).not.toContain("reader@example.com");
      expect(text).not.toContain("cv-secret-key-0123456789");
      expect(text).toContain("Transmission");
      expect(text).toContain("[redacted]");
    });
  });

  it("maps the Kapowarr error envelope for 400, 401, 403, 404, 422, and 429", async () => {
    const cases = [
      { status: 400, error: "InvalidKeyValue", code: "input" },
      { status: 401, error: "ApiKeyInvalid", code: "unauthorized" },
      { status: 403, error: "Forbidden", code: "forbidden" },
      { status: 404, error: "VolumeNotFound", code: "not_found" },
      { status: 422, error: "Unprocessable", code: "input" },
      { status: 429, error: "TooManyRequests", code: "rate_limit" },
    ];
    for (const item of cases) {
      const { fetchImpl, calls } = jsonFetch(() =>
        jsonResponse({ error: item.error, result: { value: API_KEY } }, item.status),
      );
      await withClient(fetchImpl, {}, async (client) => {
        const result = await call(client, "kapowarr_system", { action: "about" });
        expect(result.isError).toBe(true);
        expect(result.text).toContain(`HTTP ${item.status}`);
        expect(result.text).toContain(item.error);
        expect(result.text).toContain(
          `[${item.code === "not_found" ? "not-found" : item.code === "rate_limit" ? "rate-limit" : item.code}]`,
        );
      });
      expect(calls).toHaveLength(1);
    }
  });

  it("runs the full write gate matrix with zero HTTP on previews", async () => {
    for (const operation of WRITES) {
      const args = requiredArgs(operation);
      const cases: { env: string | undefined; confirm: unknown; expectWrite: boolean }[] = [
        { env: undefined, confirm: undefined, expectWrite: false },
        { env: undefined, confirm: false, expectWrite: false },
        { env: undefined, confirm: true, expectWrite: false },
        { env: "true", confirm: undefined, expectWrite: false },
        { env: "true", confirm: false, expectWrite: false },
        { env: "true", confirm: true, expectWrite: true },
        { env: "TRUE", confirm: true, expectWrite: false },
        { env: "1", confirm: true, expectWrite: false },
      ];
      for (const item of cases) {
        const extra: NodeJS.ProcessEnv = {};
        if (item.env === undefined) extra["KAPOWARR_ALLOW_WRITES"] = "";
        else extra["KAPOWARR_ALLOW_WRITES"] = item.env;
        const { fetchImpl, calls } = jsonFetch(() => envelope({ ok: true }));
        await withClient(fetchImpl, extra, async (client) => {
          const payload = { ...args };
          if (item.confirm !== undefined) payload["confirm"] = item.confirm;
          const result = await call(client, operation.tool, payload);
          expect(result.isError, `${operation.routeId} ${item.env} ${String(item.confirm)}`).toBe(
            false,
          );
          if (item.expectWrite) {
            expect(result.json).toMatchObject({ executed: true, dry_run: false, blocked: false });
            expect(calls).toHaveLength(1);
            expect(calls[0]?.method).toBe(operation.method);
            expect(calls[0]?.url).toContain(`/${pathOf(operation)}`);
            expect(calls[0]?.url).toContain("api_key=");
            expect(calls[0]?.authorization).toBeNull();
            expect(JSON.stringify(result.json)).not.toContain("api_key=");
          } else {
            expect(result.json).toMatchObject({ executed: false, dry_run: true });
            expect(calls).toHaveLength(0);
            if (item.confirm === true && item.env !== "true") {
              expect(result.json?.["blocked"]).toBe(true);
              expect(result.json?.["reason"]).toBe(WRITES_DISABLED);
            } else {
              expect(result.json?.["blocked"]).toBe(false);
            }
          }
        });
      }
    }
  }, 180_000);
});
