import { ConnectorError } from "./errors.js";
import type {
  BlocklistInput,
  ClientsInput,
  EditorInput,
  FilesInput,
  FoldersInput,
  IndexersInput,
  IssuesInput,
  LibraryInput,
  MappingsInput,
  QueueInput,
  SettingsInput,
  SystemInput,
  TasksInput,
  VolumesInput,
} from "./fields.js";
import type { QueryMap, QueryValue } from "./http.js";
import { definedQuery, fillPath } from "./json.js";
import { requireOp, type HttpMethod, type Operation } from "./operations.js";
import { currentSecretScope, type SecretScope } from "./redact.js";
import type { Runtime } from "./runtime.js";
import { jsonValueSchema } from "./schemas.js";
import { sanitizePayload } from "./sanitize.js";
import { withWrite, type WritePlan } from "./write-gate.js";

function asArgs(value: object): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) out[key] = entry;
  return out;
}

function requirePresent(value: unknown, label: string): unknown {
  if (value === undefined) {
    throw new ConnectorError("input", `${label} is required for this action.`);
  }
  return value;
}

function pathParamsOf(operation: Operation, args: Record<string, unknown>): Record<string, string> {
  const params: Record<string, string> = {};
  for (const name of operation.pathParams) {
    const value = requirePresent(args[name], name);
    if (typeof value === "number" && Number.isInteger(value)) {
      params[name] = String(value);
      continue;
    }
    if (typeof value === "string" && /^[0-9]+$/.test(value)) {
      params[name] = value;
      continue;
    }
    throw new ConnectorError("input", `${name} must be an integer.`);
  }
  return params;
}

function queryOf(operation: Operation, args: Record<string, unknown>): QueryMap | undefined {
  const record: Record<string, QueryValue | undefined> = {};
  for (const field of operation.fields) {
    if (field.in !== "query") continue;
    const value = args[field.name];
    if (field.required) requirePresent(value, field.name);
    if (value === undefined) continue;
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      record[field.name] = value;
      continue;
    }
    throw new ConnectorError("input", `${field.name} must be a string, number, or boolean.`);
  }
  return definedQuery(record);
}

function isRawBody(operation: Operation): boolean {
  const field = operation.bodyFields[0];
  return (
    operation.bodyFields.length === 1 &&
    field !== undefined &&
    (field.type === "raw_object" || field.type === "raw_list")
  );
}

function bodyOf(operation: Operation, args: Record<string, unknown>): unknown {
  if (operation.bodyFields.length === 0) return undefined;
  if (isRawBody(operation)) {
    const field = operation.bodyFields[0];
    if (field === undefined) return undefined;
    const value = args[field.name];
    if (field.required) requirePresent(value, field.name);
    return value;
  }
  const body: Record<string, unknown> = {};
  for (const field of operation.bodyFields) {
    const value = args[field.name];
    if (field.required) requirePresent(value, field.name);
    if (value === undefined) continue;
    const wire = field.name === "editor_action" ? "action" : field.name;
    body[wire] = value;
  }
  return Object.keys(body).length === 0 ? undefined : body;
}

function planFor(
  operation: Operation,
  path: string,
  body: unknown,
  query: QueryMap | undefined,
): WritePlan {
  if (operation.method === "HEAD" || operation.method === "ANY") {
    throw new ConnectorError("config", "Write plan cannot use this method.");
  }
  return {
    method: operation.method,
    path,
    query,
    body,
    headers: undefined,
    summary: operation.summary,
    warnings: operation.warnings,
  };
}

async function send(
  runtime: Runtime,
  method: HttpMethod,
  path: string,
  query: QueryMap | undefined,
  body: unknown,
  write: boolean,
): Promise<unknown> {
  if (method === "GET") {
    return runtime.client.getJson(
      { path, query, ttlSec: write ? 0 : runtime.cacheTtlSec },
      jsonValueSchema,
    );
  }
  const request = {
    path,
    query,
    body,
    headers: undefined,
    ...(write ? {} : { clearCache: false as const }),
  };
  if (method === "POST") return runtime.client.postJson(request, jsonValueSchema);
  if (method === "PUT") return runtime.client.putJson(request, jsonValueSchema);
  if (method === "PATCH") return runtime.client.patchJson(request, jsonValueSchema);
  if (method === "DELETE") return runtime.client.deleteJson(request, jsonValueSchema);
  throw new ConnectorError("config", "Unsupported HTTP method.");
}

function present(payload: unknown, scope: SecretScope): Record<string, unknown> {
  return sanitizePayload(payload, scope);
}

export async function dispatch(
  runtime: Runtime,
  tool: string,
  args: object,
): Promise<Record<string, unknown>> {
  const record = asArgs(args);
  const action = record["action"];
  if (typeof action !== "string") {
    throw new ConnectorError("input", "action is required.");
  }
  const operation = requireOp(tool, action);
  const path = fillPath(operation.path, pathParamsOf(operation, record));
  const query = queryOf(operation, record);
  const body = bodyOf(operation, record);
  const scope = currentSecretScope(runtime.scope);
  if (operation.write) {
    const plan = planFor(operation, path, body, query);
    const confirm = record["confirm"];
    if (confirm !== undefined && typeof confirm !== "boolean") {
      throw new ConnectorError("input", "confirm must be a boolean.");
    }
    return withWrite(runtime, confirm, plan, async () => {
      const result = await send(runtime, operation.method, plan.path, query, body, true);
      return present(result, scope);
    });
  }
  const result = await send(runtime, operation.method, path, query, body, false);
  return present(result, scope);
}

export async function handleSystem(
  runtime: Runtime,
  args: SystemInput,
): Promise<Record<string, unknown>> {
  return dispatch(runtime, "kapowarr_system", args);
}

export async function handleVolumes(
  runtime: Runtime,
  args: VolumesInput,
): Promise<Record<string, unknown>> {
  return dispatch(runtime, "kapowarr_volumes", args);
}

export async function handleIssues(
  runtime: Runtime,
  args: IssuesInput,
): Promise<Record<string, unknown>> {
  return dispatch(runtime, "kapowarr_issues", args);
}

export async function handleFiles(
  runtime: Runtime,
  args: FilesInput,
): Promise<Record<string, unknown>> {
  return dispatch(runtime, "kapowarr_files", args);
}

export async function handleFolders(
  runtime: Runtime,
  args: FoldersInput,
): Promise<Record<string, unknown>> {
  return dispatch(runtime, "kapowarr_folders", args);
}

export async function handleQueue(
  runtime: Runtime,
  args: QueueInput,
): Promise<Record<string, unknown>> {
  return dispatch(runtime, "kapowarr_queue", args);
}

export async function handleTasks(
  runtime: Runtime,
  args: TasksInput,
): Promise<Record<string, unknown>> {
  return dispatch(runtime, "kapowarr_tasks", args);
}

export async function handleBlocklist(
  runtime: Runtime,
  args: BlocklistInput,
): Promise<Record<string, unknown>> {
  return dispatch(runtime, "kapowarr_blocklist", args);
}

export async function handleSettings(
  runtime: Runtime,
  args: SettingsInput,
): Promise<Record<string, unknown>> {
  return dispatch(runtime, "kapowarr_settings", args);
}

export async function handleLibrary(
  runtime: Runtime,
  args: LibraryInput,
): Promise<Record<string, unknown>> {
  return dispatch(runtime, "kapowarr_library", args);
}

export async function handleIndexers(
  runtime: Runtime,
  args: IndexersInput,
): Promise<Record<string, unknown>> {
  return dispatch(runtime, "kapowarr_indexers", args);
}

export async function handleClients(
  runtime: Runtime,
  args: ClientsInput,
): Promise<Record<string, unknown>> {
  return dispatch(runtime, "kapowarr_clients", args);
}

export async function handleMappings(
  runtime: Runtime,
  args: MappingsInput,
): Promise<Record<string, unknown>> {
  return dispatch(runtime, "kapowarr_mappings", args);
}

export async function handleEditor(
  runtime: Runtime,
  args: EditorInput,
): Promise<Record<string, unknown>> {
  return dispatch(runtime, "kapowarr_editor", args);
}
