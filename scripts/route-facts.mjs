/**
 * Hand-written route facts for Casvt/Kapowarr V1.3.2.
 * Method, path, and a one-line summary in our words. No upstream text.
 */
export const PINNED_VERSION = "1.3.2";
export const PINNED_LICENSE = "GPL-3.0-only";
export const PINNED_COMMIT = "c191dda6617929c81292483a8cc07f631111dae2";
export const PINNED_TAG = "V1.3.2";
export const PINNED_TAG_OBJECT = "d0d71168b3ab132429ad00138420820e491f13cb";

export const FILES = [
  {
    path: "frontend/api.py",
    sha256: "bf500406d3ba1d6d28a5b5a2d70b133b2f7342123655c2bf3a2667185e7d8dbb",
  },
  {
    path: "backend/internals/server.py",
    sha256: "1df2b67d6a28d2873786a2371bdbe250f264e6c80ac024442481e405796167ed",
  },
  {
    path: "frontend/ui.py",
    sha256: "fe7c8602ffc80f4ea08681096e2827925326f57a7d30482e4c9e1b86b3d45ad8",
  },
];

const API = "frontend/api.py";
const UI = "frontend/ui.py";
const SERVER = "backend/internals/server.py";

const pint = (name = "id") => ({ name, required: true, type: "int" });
const oint = (name) => ({ name, required: false, type: "int" });
const pstr = (name) => ({ name, required: true, type: "string" });
const ostr = (name) => ({ name, required: false, type: "string" });
const pbool = (name) => ({ name, required: true, type: "bool" });
const obool = (name) => ({ name, required: false, type: "bool" });
const oslist = (name) => ({ name, required: false, type: "string_list" });
const pslist = (name) => ({ name, required: true, type: "string_list" });
const pilist = (name) => ({ name, required: true, type: "int_list" });
const praw = (name) => ({ name, required: true, type: "raw_object" });
const oraw = (name) => ({ name, required: false, type: "raw_object" });
const prawList = (name) => ({ name, required: true, type: "raw_list" });
const pcmd = (name) => ({ name, required: true, type: "task_cmd" });
const osort = (name) => ({ name, required: false, type: "library_sort" });
const ofilter = (name) => ({ name, required: false, type: "library_filter" });
const psource = (name) => ({ name, required: true, type: "credential_source" });

function read(tool, action, extra = {}) {
  return {
    write: false,
    destructive: false,
    tool,
    action,
    path: extra.path ?? [],
    query: extra.query ?? [],
    body: extra.body ?? [],
  };
}

function write(tool, action, extra = {}) {
  return {
    write: true,
    destructive: extra.destructive === true,
    tool,
    action,
    path: extra.path ?? [],
    query: extra.query ?? [],
    body: extra.body ?? [],
  };
}

function row(method, path, summary, source, disp) {
  return { method, path, summary, source, disp };
}

/** @type {Array<{method:string,path:string,summary:string,source:string,disp:object|string}>} */
export const ENTRIES = [
  row(
    "POST",
    "/api/auth",
    "Exchange a UI password for the API key.",
    API,
    "Password login that returns the API key. This connector uses KAPOWARR_API_KEY and does not collect the UI password.",
  ),
  row(
    "POST",
    "/api/auth/check",
    "Check that the API key is accepted.",
    API,
    read("kapowarr_system", "auth_check"),
  ),
  row(
    "GET",
    "/api/public",
    "Read which UI login mode is enabled, without requiring a key.",
    API,
    read("kapowarr_system", "public"),
  ),
  row(
    "GET",
    "/api/system/about",
    "Read the version, Python version, database location, and host OS.",
    API,
    read("kapowarr_system", "about"),
  ),
  row(
    "GET",
    "/api/system/status",
    "Read active status notices such as a full root folder or a rate limit.",
    API,
    read("kapowarr_system", "status"),
  ),
  row(
    "DELETE",
    "/api/system/status",
    "Clear one status notice, or every notice when type is omitted.",
    API,
    write("kapowarr_system", "clear_status", { query: [ostr("type")] }),
  ),
  row(
    "GET",
    "/api/system/logs",
    "Download the current log file as bytes.",
    API,
    "Log download. The response is a text file, not a JSON document.",
  ),
  row(
    "GET",
    "/api/system/tasks",
    "List tasks that are queued or running.",
    API,
    read("kapowarr_tasks", "list"),
  ),
  row(
    "POST",
    "/api/system/tasks",
    "Queue a task such as refresh_and_scan, auto_search, mass_rename, or mass_convert.",
    API,
    write("kapowarr_tasks", "run", {
      destructive: true,
      body: [
        pcmd("cmd"),
        oint("volume_id"),
        oint("issue_id"),
        oslist("filepath_filter"),
        obool("allow_skipping"),
      ],
    }),
  ),
  row(
    "GET",
    "/api/system/tasks/history",
    "Read finished tasks, optionally from an offset.",
    API,
    read("kapowarr_tasks", "history", { query: [oint("offset")] }),
  ),
  row(
    "DELETE",
    "/api/system/tasks/history",
    "Delete the task history.",
    API,
    write("kapowarr_tasks", "clear_history", { destructive: true }),
  ),
  row(
    "GET",
    "/api/system/tasks/planning",
    "Read the cron schedule for repeating tasks.",
    API,
    read("kapowarr_tasks", "planning"),
  ),
  row(
    "PUT",
    "/api/system/tasks/planning",
    "Change the cron schedule for one repeating task.",
    API,
    write("kapowarr_tasks", "update_planning", {
      body: [pstr("task_name"), pstr("schedule")],
    }),
  ),
  row(
    "GET",
    "/api/system/tasks/{task_id}",
    "Read one queued or running task.",
    API,
    read("kapowarr_tasks", "get", { path: [pint("task_id")] }),
  ),
  row(
    "DELETE",
    "/api/system/tasks/{task_id}",
    "Cancel one queued task.",
    API,
    write("kapowarr_tasks", "cancel", { destructive: true, path: [pint("task_id")] }),
  ),
  row(
    "POST",
    "/api/system/power/shutdown",
    "Stop the Kapowarr process.",
    API,
    write("kapowarr_system", "shutdown", { destructive: true }),
  ),
  row(
    "POST",
    "/api/system/power/restart",
    "Restart the Kapowarr process.",
    API,
    write("kapowarr_system", "restart", { destructive: true }),
  ),
  row(
    "GET",
    "/api/system/database",
    "Download a copy of the SQLite database.",
    API,
    "Database download. The response is a SQLite file, not JSON.",
  ),
  row(
    "POST",
    "/api/system/database",
    "Upload a replacement SQLite database as multipart form data.",
    API,
    "Multipart database upload. The body is a file, which this JSON client does not send.",
  ),
  row(
    "GET",
    "/api/system/database/backups",
    "List database backup files Kapowarr has kept.",
    API,
    read("kapowarr_settings", "backups"),
  ),
  row(
    "GET",
    "/api/system/database/backups/{b_idx}",
    "Download one database backup file.",
    API,
    "Backup download. The response is a SQLite file, not JSON.",
  ),
  row(
    "POST",
    "/api/system/database/backups/{b_idx}",
    "Replace the live database with one backup.",
    API,
    write("kapowarr_settings", "restore_backup", {
      destructive: true,
      path: [pint("b_idx")],
      body: [pbool("copy_hosting_settings")],
    }),
  ),
  row(
    "GET",
    "/api/settings",
    "Read public settings. The API key and other secrets are redacted here.",
    API,
    read("kapowarr_settings", "get"),
  ),
  row(
    "PUT",
    "/api/settings",
    "Update public settings. Host, port, or url_base changes restart the process.",
    API,
    write("kapowarr_settings", "update", { body: [praw("values")] }),
  ),
  row(
    "DELETE",
    "/api/settings",
    "Reset named settings back to their defaults.",
    API,
    write("kapowarr_settings", "reset", { body: [pslist("reset_keys")] }),
  ),
  row(
    "POST",
    "/api/settings/api_key",
    "Generate a new API key and invalidate the current one.",
    API,
    write("kapowarr_settings", "rotate_key", { destructive: true }),
  ),
  row(
    "GET",
    "/api/settings/availableformats",
    "List archive and book formats this install can convert to.",
    API,
    read("kapowarr_system", "formats"),
  ),
  row(
    "GET",
    "/api/rootfolder",
    "List root folders and their disk space.",
    API,
    read("kapowarr_folders", "list"),
  ),
  row(
    "POST",
    "/api/rootfolder",
    "Add a root folder. The directory must already exist.",
    API,
    write("kapowarr_folders", "add", { body: [pstr("folder")] }),
  ),
  row(
    "GET",
    "/api/rootfolder/{id}",
    "Read one root folder.",
    API,
    read("kapowarr_folders", "get", { path: [pint("id")] }),
  ),
  row(
    "PUT",
    "/api/rootfolder/{id}",
    "Rename one root folder path.",
    API,
    write("kapowarr_folders", "update", { path: [pint("id")], body: [pstr("folder")] }),
  ),
  row(
    "DELETE",
    "/api/rootfolder/{id}",
    "Delete one root folder record. Fails when a volume still uses it.",
    API,
    write("kapowarr_folders", "delete", { destructive: true, path: [pint("id")] }),
  ),
  row(
    "GET",
    "/api/remotemapping",
    "List path maps between an external download client and this host.",
    API,
    read("kapowarr_mappings", "list"),
  ),
  row(
    "POST",
    "/api/remotemapping",
    "Add a remote path map for one external download client.",
    API,
    write("kapowarr_mappings", "add", {
      body: [pint("external_download_client_id"), pstr("remote_path"), pstr("local_path")],
    }),
  ),
  row(
    "GET",
    "/api/remotemapping/{id}",
    "Read one remote path map.",
    API,
    read("kapowarr_mappings", "get", { path: [pint("id")] }),
  ),
  row(
    "PUT",
    "/api/remotemapping/{id}",
    "Update one remote path map.",
    API,
    write("kapowarr_mappings", "update", {
      path: [pint("id")],
      body: [oint("external_download_client_id"), ostr("remote_path"), ostr("local_path")],
    }),
  ),
  row(
    "DELETE",
    "/api/remotemapping/{id}",
    "Delete one remote path map.",
    API,
    write("kapowarr_mappings", "delete", { destructive: true, path: [pint("id")] }),
  ),
  row(
    "GET",
    "/api/indexers",
    "List indexer clients used to search for issues.",
    API,
    read("kapowarr_indexers", "list"),
  ),
  row(
    "POST",
    "/api/indexers",
    "Add an indexer client.",
    API,
    write("kapowarr_indexers", "add", {
      body: [
        pint("download_type"),
        pstr("client_type"),
        ostr("title"),
        obool("enabled"),
        ostr("url"),
        ostr("gc_service_preference"),
        obool("gc_avoid_large_downloads"),
      ],
    }),
  ),
  row(
    "GET",
    "/api/indexers/options",
    "List indexer client types and the fields each one needs.",
    API,
    read("kapowarr_indexers", "options"),
  ),
  row(
    "POST",
    "/api/indexers/test",
    "Contact an indexer with the given settings without saving them.",
    API,
    write("kapowarr_indexers", "test", {
      body: [
        pint("download_type"),
        pstr("client_type"),
        pstr("url"),
        ostr("title"),
        obool("enabled"),
        ostr("gc_service_preference"),
        obool("gc_avoid_large_downloads"),
      ],
    }),
  ),
  row(
    "GET",
    "/api/indexers/{id}",
    "Read one indexer client.",
    API,
    read("kapowarr_indexers", "get", { path: [pint("id")] }),
  ),
  row(
    "PUT",
    "/api/indexers/{id}",
    "Update one indexer client.",
    API,
    write("kapowarr_indexers", "update", {
      path: [pint("id")],
      body: [
        ostr("title"),
        obool("enabled"),
        ostr("url"),
        ostr("gc_service_preference"),
        obool("gc_avoid_large_downloads"),
      ],
    }),
  ),
  row(
    "DELETE",
    "/api/indexers/{id}",
    "Delete one indexer client.",
    API,
    write("kapowarr_indexers", "delete", { destructive: true, path: [pint("id")] }),
  ),
  row(
    "GET",
    "/api/libraryimport",
    "Propose library folders to import. This can scan disk and query ComicVine.",
    API,
    read("kapowarr_library", "propose", {
      query: [
        ostr("folder_filter"),
        oint("limit"),
        obool("only_english"),
        obool("limit_parent_folder"),
      ],
    }),
  ),
  row(
    "POST",
    "/api/libraryimport",
    "Import proposed folders as volumes. rename_files is a query flag.",
    API,
    write("kapowarr_library", "import", {
      query: [obool("rename_files")],
      body: [prawList("rows")],
    }),
  ),
  row(
    "GET",
    "/api/volumes/search",
    "Search ComicVine for volumes to add. This only queries and needs a ComicVine key.",
    API,
    read("kapowarr_volumes", "search_comicvine", { query: [pstr("query")] }),
  ),
  row(
    "POST",
    "/api/volumes/search",
    "Preview the folder name Kapowarr would use for a ComicVine volume. Nothing is saved.",
    API,
    read("kapowarr_volumes", "preview_folder", {
      body: [
        pint("comicvine_id"),
        pstr("title"),
        pint("year"),
        pint("volume_number"),
        pstr("publisher"),
        ostr("special_version"),
      ],
    }),
  ),
  row(
    "GET",
    "/api/volumes",
    "List library volumes, or search titles already in the library.",
    API,
    read("kapowarr_volumes", "list", {
      query: [ostr("query"), osort("sort"), ofilter("filter")],
    }),
  ),
  row(
    "POST",
    "/api/volumes",
    "Add a volume from a ComicVine id. auto_search true also queues a search.",
    API,
    write("kapowarr_volumes", "add", {
      body: [
        pint("comicvine_id"),
        pint("root_folder_id"),
        pbool("auto_search"),
        obool("monitor"),
        obool("monitor_new_issues"),
        ostr("monitoring_scheme"),
        ostr("volume_folder"),
        ostr("special_version"),
      ],
    }),
  ),
  row(
    "GET",
    "/api/volumes/stats",
    "Read library counts such as volumes, monitored issues, and downloaded issues.",
    API,
    read("kapowarr_volumes", "stats"),
  ),
  row(
    "GET",
    "/api/volumes/{id}",
    "Read one volume, including its issues and the files attached to those issues.",
    API,
    read("kapowarr_volumes", "get", { path: [pint("id")] }),
  ),
  row(
    "PUT",
    "/api/volumes/{id}",
    "Edit monitoring, the root folder, or the volume folder.",
    API,
    write("kapowarr_volumes", "update", {
      path: [pint("id")],
      body: [
        obool("monitored"),
        oint("root_folder"),
        ostr("volume_folder"),
        ostr("monitoring_scheme"),
      ],
    }),
  ),
  row(
    "DELETE",
    "/api/volumes/{id}",
    "Delete one volume. delete_folder true also removes its directory.",
    API,
    write("kapowarr_volumes", "delete", {
      destructive: true,
      path: [pint("id")],
      query: [pbool("delete_folder")],
    }),
  ),
  row(
    "GET",
    "/api/volumes/{id}/cover",
    "Download the volume cover as a JPEG.",
    API,
    "Cover image bytes. This is not a JSON call.",
  ),
  row(
    "GET",
    "/api/issues/{id}",
    "Read one issue, including monitored state and attached files.",
    API,
    read("kapowarr_issues", "get", { path: [pint("id")] }),
  ),
  row(
    "PUT",
    "/api/issues/{id}",
    "Mark one issue monitored or unmonitored.",
    API,
    write("kapowarr_issues", "update", { path: [pint("id")], body: [pbool("monitored")] }),
  ),
  row(
    "GET",
    "/api/volumes/{id}/manualmatch",
    "List file-to-issue matches for one volume.",
    API,
    read("kapowarr_files", "matches", { path: [pint("id")] }),
  ),
  row(
    "PUT",
    "/api/volumes/{id}/manualmatch",
    "Replace file-to-issue matches for one volume.",
    API,
    write("kapowarr_files", "update_matches", {
      path: [pint("id")],
      body: [prawList("matches")],
    }),
  ),
  row(
    "GET",
    "/api/volumes/{id}/rename",
    "Preview file renames for a volume. This does not rename anything.",
    API,
    read("kapowarr_files", "preview_rename", { path: [pint("id")] }),
  ),
  row(
    "GET",
    "/api/issues/{id}/rename",
    "Preview file renames for one issue. This does not rename anything.",
    API,
    read("kapowarr_issues", "preview_rename", { path: [pint("id")] }),
  ),
  row(
    "GET",
    "/api/volumes/{id}/convert",
    "Preview format conversion for a volume. This does not convert files.",
    API,
    read("kapowarr_files", "preview_convert", { path: [pint("id")] }),
  ),
  row(
    "GET",
    "/api/issues/{id}/convert",
    "Preview format conversion for one issue. This does not convert files.",
    API,
    read("kapowarr_issues", "preview_convert", { path: [pint("id")] }),
  ),
  row(
    "GET",
    "/api/volumes/{id}/manualsearch",
    "Search indexers for downloads for one volume. Nothing is queued.",
    API,
    read("kapowarr_files", "manual_search", { path: [pint("id")] }),
  ),
  row(
    "POST",
    "/api/volumes/{id}/download",
    "Queue a download link for one volume.",
    API,
    write("kapowarr_files", "download", {
      destructive: true,
      path: [pint("id")],
      body: [pstr("link"), pbool("force_match"), pint("indexer_id")],
    }),
  ),
  row(
    "GET",
    "/api/issues/{id}/manualsearch",
    "Search indexers for downloads for one issue. Nothing is queued.",
    API,
    read("kapowarr_issues", "manual_search", { path: [pint("id")] }),
  ),
  row(
    "POST",
    "/api/issues/{id}/download",
    "Queue a download link for one issue.",
    API,
    write("kapowarr_issues", "download", {
      destructive: true,
      path: [pint("id")],
      body: [pstr("link"), pbool("force_match"), pint("indexer_id")],
    }),
  ),
  row(
    "GET",
    "/api/activity/queue",
    "List the download queue.",
    API,
    read("kapowarr_queue", "list"),
  ),
  row(
    "DELETE",
    "/api/activity/queue",
    "Remove every item from the download queue.",
    API,
    write("kapowarr_queue", "clear", { destructive: true }),
  ),
  row(
    "GET",
    "/api/activity/queue/{download_id}",
    "Read one download queue item.",
    API,
    read("kapowarr_queue", "get", { path: [pint("download_id")] }),
  ),
  row(
    "PUT",
    "/api/activity/queue/{download_id}",
    "Move one queue item to a new index.",
    API,
    write("kapowarr_queue", "move", {
      path: [pint("download_id")],
      query: [pint("index")],
    }),
  ),
  row(
    "DELETE",
    "/api/activity/queue/{download_id}",
    "Remove one queue item. blocklist true also records the link.",
    API,
    write("kapowarr_queue", "remove", {
      destructive: true,
      path: [pint("download_id")],
      body: [obool("blocklist")],
    }),
  ),
  row(
    "GET",
    "/api/activity/history",
    "Read download history, optionally for one volume or issue.",
    API,
    read("kapowarr_queue", "history", {
      query: [oint("volume_id"), oint("issue_id"), oint("offset")],
    }),
  ),
  row(
    "DELETE",
    "/api/activity/history",
    "Delete download history.",
    API,
    write("kapowarr_queue", "clear_history", { destructive: true }),
  ),
  row(
    "DELETE",
    "/api/activity/folder",
    "Delete files sitting in the temporary download folder.",
    API,
    write("kapowarr_queue", "empty_folder", { destructive: true }),
  ),
  row(
    "GET",
    "/api/blocklist",
    "List blocklisted download links.",
    API,
    read("kapowarr_blocklist", "list", { query: [oint("offset")] }),
  ),
  row(
    "POST",
    "/api/blocklist",
    "Add one link to the blocklist.",
    API,
    write("kapowarr_blocklist", "add", {
      body: [
        pstr("web_link"),
        pint("volume_id"),
        pint("reason_id"),
        ostr("web_title"),
        ostr("web_sub_title"),
        ostr("download_link"),
        ostr("download_service"),
        oint("issue_id"),
      ],
    }),
  ),
  row(
    "DELETE",
    "/api/blocklist",
    "Clear the whole blocklist.",
    API,
    write("kapowarr_blocklist", "clear", { destructive: true }),
  ),
  row(
    "GET",
    "/api/blocklist/{id}",
    "Read one blocklist entry.",
    API,
    read("kapowarr_blocklist", "get", { path: [pint("id")] }),
  ),
  row(
    "DELETE",
    "/api/blocklist/{id}",
    "Delete one blocklist entry.",
    API,
    write("kapowarr_blocklist", "remove", { destructive: true, path: [pint("id")] }),
  ),
  row(
    "GET",
    "/api/credentials",
    "List Mega and Pixeldrain accounts. Passwords and API keys are redacted.",
    API,
    read("kapowarr_clients", "list_credentials"),
  ),
  row(
    "POST",
    "/api/credentials",
    "Add a Mega or Pixeldrain account.",
    API,
    write("kapowarr_clients", "add_credential", {
      body: [psource("source"), ostr("username"), ostr("email"), ostr("password"), ostr("api_key")],
    }),
  ),
  row(
    "GET",
    "/api/credentials/{id}",
    "Read one stored account. Passwords and API keys are redacted.",
    API,
    read("kapowarr_clients", "get_credential", { path: [pint("id")] }),
  ),
  row(
    "DELETE",
    "/api/credentials/{id}",
    "Delete one stored account.",
    API,
    write("kapowarr_clients", "delete_credential", { destructive: true, path: [pint("id")] }),
  ),
  row(
    "GET",
    "/api/externalclients",
    "List external download clients. Passwords and tokens are redacted.",
    API,
    read("kapowarr_clients", "list"),
  ),
  row(
    "POST",
    "/api/externalclients",
    "Add an external download client such as qBittorrent or Transmission.",
    API,
    write("kapowarr_clients", "add", {
      body: [
        pint("download_type"),
        pstr("client_type"),
        ostr("title"),
        obool("enabled"),
        ostr("base_url"),
        ostr("username"),
        ostr("password"),
        ostr("api_token"),
      ],
    }),
  ),
  row(
    "GET",
    "/api/externalclients/options",
    "List external client types and the fields each one needs.",
    API,
    read("kapowarr_clients", "options"),
  ),
  row(
    "POST",
    "/api/externalclients/test",
    "Contact an external client with the given settings without saving them.",
    API,
    write("kapowarr_clients", "test", {
      body: [
        pint("download_type"),
        ostr("client_type"),
        ostr("base_url"),
        ostr("username"),
        ostr("password"),
        ostr("api_token"),
      ],
    }),
  ),
  row(
    "GET",
    "/api/externalclients/{id}",
    "Read one external download client. Passwords and tokens are redacted.",
    API,
    read("kapowarr_clients", "get", { path: [pint("id")] }),
  ),
  row(
    "PUT",
    "/api/externalclients/{id}",
    "Update one external download client.",
    API,
    write("kapowarr_clients", "update", {
      path: [pint("id")],
      body: [
        ostr("title"),
        obool("enabled"),
        ostr("base_url"),
        ostr("username"),
        ostr("password"),
        ostr("api_token"),
      ],
    }),
  ),
  row(
    "DELETE",
    "/api/externalclients/{id}",
    "Delete one external download client.",
    API,
    write("kapowarr_clients", "delete", { destructive: true, path: [pint("id")] }),
  ),
  row(
    "POST",
    "/api/masseditor",
    "Run one library action on many volumes. Pass the Kapowarr action name as editor_action.",
    API,
    write("kapowarr_editor", "run", {
      destructive: true,
      body: [pstr("editor_action"), pilist("volume_ids"), oraw("args")],
    }),
  ),
  row(
    "GET",
    "/api/files/{f_id}",
    "Read one library file record by its id.",
    API,
    read("kapowarr_files", "get", { path: [pint("f_id")] }),
  ),
  row(
    "DELETE",
    "/api/files/{f_id}",
    "Delete one issue file from disk and from the library.",
    API,
    write("kapowarr_files", "delete", { destructive: true, path: [pint("f_id")] }),
  ),
  row(
    "GET",
    "/api/socket.io",
    "Socket.IO handshake for the web UI.",
    SERVER,
    "Socket.IO channel. The handshake carries api_key in the socket payload, and the frames are not a JSON tool call.",
  ),
  row(
    "POST",
    "/api/socket.io",
    "Socket.IO polling post for the web UI.",
    SERVER,
    "Socket.IO polling write. Frames are not a JSON tool call.",
  ),
  row(
    "GET",
    "/manifest.json",
    "Browser web-app manifest for the built-in UI.",
    UI,
    "Web UI manifest. Not a library API.",
  ),
  row(
    "GET",
    "/login",
    "HTML login page.",
    UI,
    "HTML page for the built-in web UI. Not a JSON API.",
  ),
  row("GET", "/", "HTML library page.", UI, "HTML page for the built-in web UI. Not a JSON API."),
  row(
    "GET",
    "/add",
    "HTML page for adding a volume.",
    UI,
    "HTML page for the built-in web UI. Not a JSON API.",
  ),
  row(
    "GET",
    "/library-import",
    "HTML page for importing folders.",
    UI,
    "HTML page for the built-in web UI. Not a JSON API.",
  ),
  row(
    "GET",
    "/volumes/{id}",
    "HTML page for one volume.",
    UI,
    "HTML page for the built-in web UI. Not a JSON API.",
  ),
  row(
    "GET",
    "/activity/queue",
    "HTML download queue page.",
    UI,
    "HTML page for the built-in web UI. Not a JSON API.",
  ),
  row(
    "GET",
    "/activity/history",
    "HTML download history page.",
    UI,
    "HTML page for the built-in web UI. Not a JSON API.",
  ),
  row(
    "GET",
    "/activity/blocklist",
    "HTML blocklist page.",
    UI,
    "HTML page for the built-in web UI. Not a JSON API.",
  ),
  row(
    "GET",
    "/system/status",
    "HTML status page.",
    UI,
    "HTML page for the built-in web UI. Not a JSON API.",
  ),
  row(
    "GET",
    "/system/tasks",
    "HTML tasks page.",
    UI,
    "HTML page for the built-in web UI. Not a JSON API.",
  ),
  row(
    "GET",
    "/system/backups",
    "HTML backups page.",
    UI,
    "HTML page for the built-in web UI. Not a JSON API.",
  ),
  row(
    "GET",
    "/settings",
    "Redirect to the media-management settings page.",
    UI,
    "HTML settings redirect for the built-in web UI. Not a JSON API.",
  ),
  row(
    "GET",
    "/settings/mediamanagement",
    "HTML media-management settings page.",
    UI,
    "HTML page for the built-in web UI. Not a JSON API.",
  ),
  row(
    "GET",
    "/settings/indexers",
    "HTML indexer settings page.",
    UI,
    "HTML page for the built-in web UI. Not a JSON API.",
  ),
  row(
    "GET",
    "/settings/download",
    "HTML download settings page.",
    UI,
    "HTML page for the built-in web UI. Not a JSON API.",
  ),
  row(
    "GET",
    "/settings/downloadclients",
    "HTML download-client settings page.",
    UI,
    "HTML page for the built-in web UI. Not a JSON API.",
  ),
  row(
    "GET",
    "/settings/metadata",
    "HTML metadata settings page.",
    UI,
    "HTML page for the built-in web UI. Not a JSON API.",
  ),
  row(
    "GET",
    "/settings/general",
    "HTML general settings page, including the API key field.",
    UI,
    "HTML page for the built-in web UI. Not a JSON API.",
  ),
  row(
    "GET",
    "/static/{path}",
    "Static CSS, JavaScript, and images for the built-in UI.",
    SERVER,
    "Static files for the built-in web UI. Not a JSON API.",
  ),
];

export function operationId(method, path) {
  if (path === "/") return `${method.toLowerCase()}_ui_root`;
  const slug = path
    .replace(/^\//, "")
    .replace(/\{([^}]+)\}/g, "$1")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");
  return `${method.toLowerCase()}_${slug}`;
}

export function routesFromEntries() {
  return ENTRIES.map((entry) => ({
    method: entry.method,
    path: entry.path,
    operationId: operationId(entry.method, entry.path),
    summary: entry.summary,
    sourceFile: entry.source,
    spec: false,
  }));
}

export function mapFromEntries() {
  /** @type {Record<string, object>} */
  const map = {};
  for (const entry of ENTRIES) {
    if (typeof entry.disp === "string") continue;
    map[`${entry.method} ${entry.path}`] = entry.disp;
  }
  return map;
}

export function excludeFromEntries() {
  /** @type {Record<string, string>} */
  const excluded = {};
  for (const entry of ENTRIES) {
    if (typeof entry.disp !== "string") continue;
    excluded[`${entry.method} ${entry.path}`] = entry.disp;
  }
  return excluded;
}
