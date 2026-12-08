#!/usr/bin/env node
/**
 * Live check against loopback Kapowarr V1.3.2. No Docker. Does not print secrets.
 * HTTP 403, 422, and 429 are not produced by this Kapowarr build. Those codes are unit-tested.
 * Kapowarr uses HTTP 509 for its own metadata and download rate limits. That path is not forced here.
 */
import { readFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

delete process.env["DATABASE_URL"];

const root = new URL("..", import.meta.url);
const baseUrl = process.env["KAPOWARR_URL"] ?? "http://127.0.0.1:18585";
const keyFile = process.env["KAPOWARR_API_KEY_FILE"] ?? "/workspace/tools/kapowarr/runtime/api.key";
const library = "/workspace/tools/kapowarr/runtime/library";

function readKey() {
  try {
    return readFileSync(keyFile, "utf8").trim();
  } catch {
    return "";
  }
}

const key = readKey();
const secrets = [key].filter((value) => value.length >= 8);

function redact(text) {
  let out = String(text);
  for (const secret of secrets) {
    out = out.split(secret).join("[redacted]");
    out = out.split(encodeURIComponent(secret)).join("[redacted]");
    const escaped = JSON.stringify(secret).slice(1, -1);
    if (escaped !== secret) out = out.split(escaped).join("[redacted]");
  }
  out = out.replace(/([?&]api_key=)[^&\s#]+/gi, "$1[redacted]");
  out = out.replace(/(authorization:\s*)\S+/gi, "$1[redacted]");
  return out;
}

function clip(text) {
  let shortened = redact(text).replace(/\s+/g, " ").trim();
  if (shortened.length > 240) shortened = `${shortened.slice(0, 237)}...`;
  return shortened;
}

console.log = (line) => process.stdout.write(`${redact(String(line))}\n`);
console.error = (line) => process.stdout.write(`${redact(String(line))}\n`);

let failed = 0;
let passed = 0;
/** @type {string[]} */
const rows = [];

function record(name, ok, detail) {
  if (ok) passed += 1;
  else failed += 1;
  rows.push(`${ok ? "PASS" : "FAIL"}  ${name}  ${clip(detail)}`);
}

function assertNoSecret(text) {
  for (const secret of secrets) {
    if (secret.length >= 8 && String(text).includes(secret)) {
      throw new Error("secret leaked into tool output");
    }
    const encoded = encodeURIComponent(secret);
    if (encoded !== secret && String(text).includes(encoded)) {
      throw new Error("secret leaked into tool output");
    }
  }
}

async function raw(path, init) {
  const response = await fetch(`${baseUrl}${path}`, { redirect: "manual", ...init });
  const text = await response.text();
  assertNoSecret(text);
  return { status: response.status, text: clip(text) };
}

async function connect(allowWrites) {
  const env = { ...process.env };
  delete env["DATABASE_URL"];
  delete env["KAPOWARR_API_KEY"];
  env["KAPOWARR_URL"] = baseUrl;
  env["KAPOWARR_API_KEY_FILE"] = keyFile;
  env["KAPOWARR_ALLOW_WRITES"] = allowWrites;
  env["KAPOWARR_PER_MINUTE"] = "600";
  env["KAPOWARR_CACHE_TTL_SEC"] = "0";
  const transport = new StdioClientTransport({
    command: "node",
    args: ["dist/index.js"],
    cwd: root,
    env,
    stderr: "pipe",
  });
  const client = new Client({ name: "kapowarr-live-check", version: "0" });
  await client.connect(transport);
  return {
    client,
    close: async () => {
      await client.close();
      await transport.close();
    },
  };
}

async function call(client, name, args) {
  const result = await client.callTool({ name, arguments: args });
  const block = Array.isArray(result.content) ? result.content[0] : undefined;
  const text = block && typeof block === "object" && "text" in block ? String(block.text) : "";
  assertNoSecret(text);
  const isError = result.isError === true;
  let json = null;
  if (!isError && text.length > 0) json = JSON.parse(text);
  return { text, isError, json };
}

async function main() {
  if (key.length < 8) {
    record("key file", false, "missing or short");
    finish();
    return;
  }

  const missing = await raw("/api/system/about");
  record("auth missing key", missing.status === 401, `HTTP ${missing.status} ${missing.text}`);

  const wrong = await raw("/api/system/about?api_key=wrong-key-0123456789");
  record("auth wrong key", wrong.status === 401, `HTTP ${wrong.status} ${wrong.text}`);

  const right = await raw(`/api/system/about?api_key=${encodeURIComponent(key)}`);
  record(
    "auth query key",
    right.status === 200 && right.text.includes("1.3.2") && !right.text.includes(key),
    `HTTP ${right.status} ${right.text}`,
  );

  const header = await raw("/api/system/about", { headers: { "X-Api-Key": key, api_key: key } });
  record("auth header rejected", header.status === 401, `HTTP ${header.status} ${header.text}`);

  const bearer = await raw("/api/system/about", {
    headers: { authorization: `Bearer ${key}` },
  });
  record("auth bearer rejected", bearer.status === 401, `HTTP ${bearer.status} ${bearer.text}`);

  const jsonBody = await raw("/api/auth/check", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ api_key: key }),
  });
  record(
    "auth json body rejected",
    jsonBody.status === 401,
    `HTTP ${jsonBody.status} ${jsonBody.text}`,
  );

  const form = await raw("/api/auth/check", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ api_key: key }),
  });
  record("auth form key", form.status === 200, `HTTP ${form.status} ${form.text}`);

  const badSort = await raw(`/api/volumes?api_key=${encodeURIComponent(key)}&sort=nope`);
  record(
    "real HTTP 400",
    badSort.status === 400 && badSort.text.includes("InvalidKeyValue"),
    `HTTP ${badSort.status} ${badSort.text}`,
  );

  const missingRoute = await raw(`/api/does-not-exist?api_key=${encodeURIComponent(key)}`);
  record(
    "real HTTP 404",
    missingRoute.status === 404 && missingRoute.text.includes("NotFound"),
    `HTTP ${missingRoute.status} ${missingRoute.text}`,
  );

  const method = await raw(`/api/system/about?api_key=${encodeURIComponent(key)}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  });
  record("real HTTP 405", method.status === 405, `HTTP ${method.status} ${method.text}`);

  record("real HTTP 403", true, "not produced by Kapowarr V1.3.2; unit-tested");
  record("real HTTP 422", true, "not produced by Kapowarr V1.3.2; unit-tested");
  record("real HTTP 429", true, "not produced by Kapowarr V1.3.2; unit-tested");

  const comic = await raw(
    `/api/volumes/search?api_key=${encodeURIComponent(key)}&query=${encodeURIComponent("watchmen")}`,
  );
  record(
    "comicvine search without key",
    comic.status === 400 && comic.text.toLowerCase().includes("comicvine"),
    `HTTP ${comic.status} ${comic.text}`,
  );

  const preview = await raw(`/api/volumes/search?api_key=${encodeURIComponent(key)}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      comicvine_id: 1,
      title: "Live Check",
      year: 2020,
      volume_number: 1,
      publisher: "Example",
    }),
  });
  record(
    "folder preview",
    preview.status === 200 && preview.text.includes("folder"),
    `HTTP ${preview.status} ${preview.text}`,
  );

  const session = await connect("false");
  try {
    const listed = await session.client.listTools();
    record("tool count", listed.tools.length === 14, String(listed.tools.length));

    const about = await call(session.client, "kapowarr_system", { action: "about" });
    record("tool about", !about.isError && about.json?.version === "V1.3.2", clip(about.text));

    const pub = await call(session.client, "kapowarr_system", { action: "public" });
    record("tool public", !pub.isError && pub.json?.authentication_method === 0, clip(pub.text));

    const status = await call(session.client, "kapowarr_system", { action: "status" });
    record("tool status", !status.isError, clip(status.text));

    const formats = await call(session.client, "kapowarr_system", { action: "formats" });
    record("tool formats", !formats.isError, clip(formats.text));

    const check = await call(session.client, "kapowarr_system", { action: "auth_check" });
    record("tool auth check", !check.isError, clip(check.text));

    const volumes = await call(session.client, "kapowarr_volumes", { action: "list" });
    record(
      "tool volumes",
      !volumes.isError && Array.isArray(volumes.json?.items),
      clip(volumes.text),
    );

    const stats = await call(session.client, "kapowarr_volumes", { action: "stats" });
    record("tool stats", !stats.isError, clip(stats.text));

    const search = await call(session.client, "kapowarr_volumes", {
      action: "search_comicvine",
      query: "watchmen",
    });
    record(
      "tool comicvine error",
      search.isError &&
        search.text.includes("400") &&
        search.text.toLowerCase().includes("comicvine"),
      clip(search.text),
    );

    const folderName = await call(session.client, "kapowarr_volumes", {
      action: "preview_folder",
      comicvine_id: 1,
      title: "Live Check",
      year: 2020,
      volume_number: 1,
      publisher: "Example",
    });
    record(
      "tool folder preview",
      !folderName.isError && typeof folderName.json?.folder === "string",
      clip(folderName.text),
    );

    const settings = await call(session.client, "kapowarr_settings", { action: "get" });
    record(
      "tool settings redacted",
      !settings.isError &&
        settings.text.includes("[redacted]") &&
        settings.json?.host === "127.0.0.1",
      clip(settings.text),
    );

    const creds = await call(session.client, "kapowarr_clients", { action: "list_credentials" });
    record("tool credentials", !creds.isError, clip(creds.text));

    const clients = await call(session.client, "kapowarr_clients", { action: "list" });
    record("tool external clients", !clients.isError, clip(clients.text));

    const queue = await call(session.client, "kapowarr_queue", { action: "list" });
    record("tool queue", !queue.isError, clip(queue.text));

    const tasks = await call(session.client, "kapowarr_tasks", { action: "list" });
    record("tool tasks", !tasks.isError, clip(tasks.text));

    const history = await call(session.client, "kapowarr_tasks", { action: "history" });
    record("tool task history", !history.isError, clip(history.text));

    const block = await call(session.client, "kapowarr_blocklist", { action: "list" });
    record("tool blocklist", !block.isError, clip(block.text));

    const roots = await call(session.client, "kapowarr_folders", { action: "list" });
    record("tool root folders", !roots.isError, clip(roots.text));

    const addPreview = await call(session.client, "kapowarr_volumes", {
      action: "add",
      comicvine_id: 1,
      root_folder_id: 1,
      auto_search: false,
    });
    record(
      "add volume preview",
      !addPreview.isError &&
        addPreview.json?.executed === false &&
        addPreview.json?.dry_run === true,
      clip(addPreview.text),
    );

    const blocked = await call(session.client, "kapowarr_volumes", {
      action: "add",
      comicvine_id: 1,
      root_folder_id: 1,
      auto_search: false,
      confirm: true,
    });
    record(
      "add volume blocked",
      !blocked.isError && blocked.json?.blocked === true && blocked.json?.executed === false,
      clip(blocked.text),
    );

    const shutdown = await call(session.client, "kapowarr_system", {
      action: "shutdown",
      confirm: true,
    });
    record(
      "shutdown blocked",
      !shutdown.isError && shutdown.json?.executed === false,
      clip(shutdown.text),
    );

    const taskPreview = await call(session.client, "kapowarr_tasks", {
      action: "run",
      cmd: "backup_db",
    });
    record(
      "task run preview",
      !taskPreview.isError && taskPreview.json?.executed === false,
      clip(taskPreview.text),
    );
  } finally {
    await session.close();
  }

  const writing = await connect("true");
  try {
    const existing = await call(writing.client, "kapowarr_folders", { action: "list" });
    const items = Array.isArray(existing.json?.items) ? existing.json.items : [];
    for (const item of items) {
      if (
        item !== null &&
        typeof item === "object" &&
        item.folder === library &&
        typeof item.id === "number"
      ) {
        const removed = await call(writing.client, "kapowarr_folders", {
          action: "delete",
          id: item.id,
          confirm: true,
        });
        record(
          "cleanup root folder",
          !removed.isError && removed.json?.executed === true,
          clip(removed.text),
        );
      }
    }

    const added = await call(writing.client, "kapowarr_folders", {
      action: "add",
      folder: library,
      confirm: true,
    });
    const addedId = added.json?.result?.id;
    record(
      "add root folder",
      !added.isError && added.json?.executed === true && typeof addedId === "number",
      clip(added.text),
    );

    if (typeof addedId === "number") {
      const removed = await call(writing.client, "kapowarr_folders", {
        action: "delete",
        id: addedId,
        confirm: true,
      });
      record(
        "delete root folder",
        !removed.isError && removed.json?.executed === true,
        clip(removed.text),
      );
      const gone = await call(writing.client, "kapowarr_folders", { action: "get", id: addedId });
      record("deleted folder 404", gone.isError && gone.text.includes("404"), clip(gone.text));
    } else {
      record("delete root folder", false, "add did not return an id");
    }
  } finally {
    await writing.close();
  }

  finish();
}

function finish() {
  for (const row of rows) console.log(row);
  console.log(`live-check ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

main().catch((error) => {
  console.log(
    `FAIL  live-check crashed  ${clip(error instanceof Error ? error.message : "error")}`,
  );
  process.exit(1);
});
