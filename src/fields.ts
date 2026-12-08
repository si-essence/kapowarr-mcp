import { z, type core, type ZodType } from "zod";
import { confirmField } from "./confirm.js";
import { operationsForTool, type FieldSchema } from "./operations.js";
import { fixedError } from "./zod-messages.js";

export { confirmField };

const actionError = fixedError("action must be a published Kapowarr operation for this tool");
const stringError = fixedError("must be a string of 1 to 8000 characters");
const intError = fixedError("must be an integer");
const boolError = fixedError("must be a boolean");
const listError = fixedError("must be a list of strings");
const intListError = fixedError("must be a list of integers");
const objectError = fixedError("must be a JSON object");
const rowsError = fixedError("must be a list of JSON objects");
const cmdError = fixedError(
  "must be a task command such as refresh_and_scan, auto_search, mass_rename, mass_convert, update_all, backup_db, or rss_sync",
);
const sortError = fixedError(
  "must be title, year, volume_number, recently_added, publisher, wanted, or recently_released",
);
const filterError = fixedError("must be wanted or monitored");
const sourceError = fixedError("must be mega or pixeldrain");

export const TASK_CMDS = [
  "auto_search",
  "auto_search_issue",
  "backup_db",
  "mass_convert",
  "mass_convert_issue",
  "mass_rename",
  "mass_rename_issue",
  "refresh_and_scan",
  "rss_sync",
  "update_all",
] as const;

const SORTS = [
  "publisher",
  "recently_added",
  "recently_released",
  "title",
  "volume_number",
  "wanted",
  "year",
] as const;

const FILTERS = ["monitored", "wanted"] as const;
const SOURCES = ["mega", "pixeldrain"] as const;

function hasControlChar(value: string): boolean {
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (code <= 31 || code === 127) return true;
  }
  return false;
}

export function actionField(actions: [string, ...string[]]): z.ZodType<string> {
  return z.enum(actions, { error: actionError }).describe("Kapowarr operation to call.");
}

const stringField = z
  .string()
  .min(1)
  .max(8000)
  .refine((value) => !hasControlChar(value), { error: stringError });

const intField = z.number().int({ error: intError });
const boolField = z.boolean({ error: boolError });
const stringListField = z.array(stringField).max(200, { error: listError });
const intListField = z.array(intField).max(500, { error: intListError });
const objectField = z.record(z.string(), z.unknown(), { error: objectError });
const rowsField = z.array(objectField).min(1).max(500, { error: rowsError });
const cmdField = z.enum(TASK_CMDS, { error: cmdError });
const sortField = z.enum(SORTS, { error: sortError });
const filterField = z.enum(FILTERS, { error: filterError });
const sourceField = z.enum(SOURCES, { error: sourceError });

function zodFor(field: FieldSchema): ZodType {
  switch (field.type) {
    case "string":
      return stringField;
    case "int":
      return intField;
    case "bool":
      return boolField;
    case "string_list":
      return stringListField;
    case "int_list":
      return intListField;
    case "raw_object":
      return objectField;
    case "raw_list":
      return rowsField;
    case "task_cmd":
      return cmdField;
    case "library_sort":
      return sortField;
    case "library_filter":
      return filterField;
    case "credential_source":
      return sourceField;
    default:
      return stringField;
  }
}

function inputKeysFor(tool: string, action: string): ReadonlySet<string> | undefined {
  const operation = operationsForTool(tool).find((item) => item.action === action);
  if (operation === undefined) return undefined;
  const keys = new Set<string>(["action"]);
  for (const field of operation.fields) keys.add(field.name);
  for (const field of operation.bodyFields) keys.add(field.name);
  if (operation.write) keys.add("confirm");
  return keys;
}

function rejectForeignFields(tool: string) {
  return (value: Record<string, unknown>, ctx: core.$RefinementCtx): void => {
    const action = value["action"];
    if (typeof action !== "string") return;
    const allowed = inputKeysFor(tool, action);
    if (allowed === undefined) return;
    for (const key of Object.keys(value)) {
      if (allowed.has(key)) continue;
      ctx.addIssue({
        code: "custom",
        path: [key],
        message: `${key} is not valid for ${action}`,
      });
    }
  };
}

export function toolInput(tool: string): z.ZodObject<Record<string, ZodType>> {
  const operations = operationsForTool(tool);
  const actions = operations.map((operation) => operation.action);
  if (actions.length === 0 || actions[0] === undefined) {
    throw new Error(`No operations for ${tool}`);
  }
  const shape: Record<string, ZodType> = {
    action: actionField(actions as [string, ...string[]]),
  };
  const seen = new Set<string>();
  for (const operation of operations) {
    for (const field of [...operation.fields, ...operation.bodyFields]) {
      if (seen.has(field.name)) continue;
      seen.add(field.name);
      shape[field.name] = zodFor(field).optional().describe(field.name);
    }
  }
  if (operations.some((operation) => operation.write)) {
    shape["confirm"] = confirmField;
  }
  return z.object(shape).strict().superRefine(rejectForeignFields(tool));
}

export const systemInput = toolInput("kapowarr_system");
export const volumesInput = toolInput("kapowarr_volumes");
export const issuesInput = toolInput("kapowarr_issues");
export const filesInput = toolInput("kapowarr_files");
export const foldersInput = toolInput("kapowarr_folders");
export const queueInput = toolInput("kapowarr_queue");
export const tasksInput = toolInput("kapowarr_tasks");
export const blocklistInput = toolInput("kapowarr_blocklist");
export const settingsInput = toolInput("kapowarr_settings");
export const libraryInput = toolInput("kapowarr_library");
export const indexersInput = toolInput("kapowarr_indexers");
export const clientsInput = toolInput("kapowarr_clients");
export const mappingsInput = toolInput("kapowarr_mappings");
export const editorInput = toolInput("kapowarr_editor");

export type SystemInput = z.infer<typeof systemInput>;
export type VolumesInput = z.infer<typeof volumesInput>;
export type IssuesInput = z.infer<typeof issuesInput>;
export type FilesInput = z.infer<typeof filesInput>;
export type FoldersInput = z.infer<typeof foldersInput>;
export type QueueInput = z.infer<typeof queueInput>;
export type TasksInput = z.infer<typeof tasksInput>;
export type BlocklistInput = z.infer<typeof blocklistInput>;
export type SettingsInput = z.infer<typeof settingsInput>;
export type LibraryInput = z.infer<typeof libraryInput>;
export type IndexersInput = z.infer<typeof indexersInput>;
export type ClientsInput = z.infer<typeof clientsInput>;
export type MappingsInput = z.infer<typeof mappingsInput>;
export type EditorInput = z.infer<typeof editorInput>;
