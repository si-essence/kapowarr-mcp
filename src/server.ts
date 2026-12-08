import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { toolDescription, toolName } from "./brand.js";
import { CONNECTOR_NAME, CONNECTOR_TITLE, CONNECTOR_VERSION } from "./constants.js";
import {
  blocklistInput,
  clientsInput,
  editorInput,
  filesInput,
  foldersInput,
  indexersInput,
  issuesInput,
  libraryInput,
  mappingsInput,
  queueInput,
  settingsInput,
  systemInput,
  tasksInput,
  volumesInput,
} from "./fields.js";
import {
  handleBlocklist,
  handleClients,
  handleEditor,
  handleFiles,
  handleFolders,
  handleIndexers,
  handleIssues,
  handleLibrary,
  handleMappings,
  handleQueue,
  handleSettings,
  handleSystem,
  handleTasks,
  handleVolumes,
} from "./handlers.js";
import { operationsForTool } from "./operations.js";
import type { Runtime } from "./runtime.js";
import {
  READ_ONLY_REMOTE,
  WRITE_DESTRUCTIVE,
  registerConnectorTool,
  type ToolAnnotations,
  type ToolContext,
} from "./tools.js";

const WRITE_REMOTE: ToolAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  openWorldHint: true,
  idempotentHint: false,
};

const LEADS: Record<string, string> = {
  kapowarr_system:
    "Read about, status, public login mode, and conversion formats, or clear a status notice. shutdown and restart stop or restart Kapowarr.",
  kapowarr_volumes:
    "List or search the library, read one volume with its issues and files, read stats, search ComicVine, or preview a folder name. add, update, and delete change the library. Add needs a ComicVine id. Set auto_search false unless a search should be queued.",
  kapowarr_issues:
    "Read one issue or preview a rename or conversion. update sets monitored. download queues a link. manual_search only queries indexers.",
  kapowarr_files:
    "Read one file, list matches, or preview a rename or conversion for a volume. The volume get action on kapowarr_volumes lists files nested on issues. delete removes a file. download queues a link.",
  kapowarr_folders:
    "List, read, add, rename, or delete root folders. The folder must exist before add. Delete fails when a volume still uses the folder.",
  kapowarr_queue:
    "List the download queue and history. clear, remove, and empty_folder change or delete downloads. move reorders one item.",
  kapowarr_tasks:
    "List tasks, history, and schedules. run queues a command such as refresh_and_scan, auto_search, mass_rename, or mass_convert. cancel and clear_history remove records.",
  kapowarr_blocklist:
    "List blocklisted links. add, remove, and clear change the list. reason_id 1 is a broken link, 3 is no working links, and 4 is added by the user.",
  kapowarr_settings:
    "Read settings with secrets redacted, update a JSON object of public settings, reset keys, list backups, or restore one backup. rotate_key invalidates the current API key.",
  kapowarr_library:
    "Propose folder imports or import the chosen rows. propose can scan disk and query ComicVine. rename_files is a query flag on import.",
  kapowarr_indexers:
    "List indexer clients and their option schema. add, update, delete, and test change or contact an indexer. test does not save.",
  kapowarr_clients:
    "Read Mega, Pixeldrain, and external download clients with passwords and tokens redacted. Writes add, update, delete, or test those records. test does not save.",
  kapowarr_mappings: "List and edit path maps between an external download client and this host.",
  kapowarr_editor:
    "Run one mass-editor action on many volume ids. editor_action delete removes those volumes. Other editor_action values include monitor, unmonitor, search, rename, convert, and root_folder.",
};

export function createServer(runtime: Runtime): McpServer {
  const server = new McpServer({
    name: CONNECTOR_NAME,
    title: CONNECTOR_TITLE,
    version: CONNECTOR_VERSION,
  });
  const ctx: ToolContext = { secrets: runtime.secrets, logger: runtime.logger };

  register(server, ctx, "kapowarr_system", systemInput, (args) => handleSystem(runtime, args));
  register(server, ctx, "kapowarr_volumes", volumesInput, (args) => handleVolumes(runtime, args));
  register(server, ctx, "kapowarr_issues", issuesInput, (args) => handleIssues(runtime, args));
  register(server, ctx, "kapowarr_files", filesInput, (args) => handleFiles(runtime, args));
  register(server, ctx, "kapowarr_folders", foldersInput, (args) => handleFolders(runtime, args));
  register(server, ctx, "kapowarr_queue", queueInput, (args) => handleQueue(runtime, args));
  register(server, ctx, "kapowarr_tasks", tasksInput, (args) => handleTasks(runtime, args));
  register(server, ctx, "kapowarr_blocklist", blocklistInput, (args) =>
    handleBlocklist(runtime, args),
  );
  register(server, ctx, "kapowarr_settings", settingsInput, (args) =>
    handleSettings(runtime, args),
  );
  register(server, ctx, "kapowarr_library", libraryInput, (args) => handleLibrary(runtime, args));
  register(server, ctx, "kapowarr_indexers", indexersInput, (args) =>
    handleIndexers(runtime, args),
  );
  register(server, ctx, "kapowarr_clients", clientsInput, (args) => handleClients(runtime, args));
  register(server, ctx, "kapowarr_mappings", mappingsInput, (args) =>
    handleMappings(runtime, args),
  );
  register(server, ctx, "kapowarr_editor", editorInput, (args) => handleEditor(runtime, args));
  return server;
}

function register<Shape extends import("zod").ZodRawShape>(
  server: McpServer,
  ctx: ToolContext,
  name: string,
  inputSchema: import("zod").ZodObject<Shape>,
  handler: (
    args: import("zod").infer<import("zod").ZodObject<Shape>>,
  ) => Promise<Record<string, unknown>>,
): void {
  const lead = LEADS[name];
  if (lead === undefined) {
    throw new Error(`Missing tool description for ${name}`);
  }
  registerConnectorTool(
    server,
    {
      name: toolName(name),
      description: toolDescription(`${lead} ${gateText(name)}`),
      inputSchema,
      annotations: annotationsFor(name),
      handler,
    },
    ctx,
  );
}

function gateText(name: string): string {
  const operations = operationsForTool(name);
  const writes = operations
    .filter((operation) => operation.write)
    .map((operation) => operation.action);
  if (writes.length === 0) return "Reads only.";
  return `Writes (${writes.join(", ")}) run only when confirm is true and KAPOWARR_ALLOW_WRITES=true. Otherwise the tool returns a dry-run and sends nothing.`;
}

function annotationsFor(name: string): ToolAnnotations {
  const operations = operationsForTool(name);
  if (operations.some((operation) => operation.destructive)) return WRITE_DESTRUCTIVE;
  if (operations.some((operation) => operation.write)) return WRITE_REMOTE;
  return READ_ONLY_REMOTE;
}
