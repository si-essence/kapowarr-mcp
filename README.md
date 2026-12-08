# kapowarr-mcp

MCP connector for a self-hosted [Kapowarr](https://github.com/Casvt/Kapowarr) comic library. It speaks the HTTP API over stdio and over stateless Streamable HTTP on localhost.

Kapowarr is GPL-3.0-only software from Casvt/Kapowarr. This connector pins release tag `V1.3.2` (published 2026-09-14). The annotated tag object is `d0d71168b3ab132429ad00138420820e491f13cb`. The commit is `c191dda6617929c81292483a8cc07f631111dae2`. This connector is MIT. It does not vendor Kapowarr source, docs, response schemas, or description text. It is not affiliated with Casvt.

`spec/api-inventory.json` is a hand-written inventory: method, path, and a one-line summary in our own words. It records version 1.3.2, that commit, the tag object, GPL-3.0-only, sha256 of `frontend/api.py`, `backend/internals/server.py`, and `frontend/ui.py`, and `routeTreeSha256`. `scripts/gen-operations.mjs` maps every inventory route onto a tool action or an exclusion and writes `src/operations.ts` and `kapowarr.routes.json`. A route that is neither mapped nor excluded fails generation. Do not edit `src/operations.ts` by hand. `npm run ci` runs the generator with `--check`.

## Auth

Kapowarr reads the API key from `request.values` only: the `api_key` query parameter, or a form field of the same name. A header is not accepted. A JSON body field named `api_key` is not accepted. `POST /api/auth` returns the raw key when the UI password matches. That route is not a tool. This connector never collects the UI password.

The client adds `api_key` itself at send time. Callers cannot pass an `api_key` query field. Previews do not contain the key. The key is stripped from cache keys.

Prefer `KAPOWARR_API_KEY_FILE` (mode 0600). When a file and an inline key are both set, the file is what is sent and the unused inline key is still redacted. Group- or world-readable key files are rejected.

Redaction covers the configured key (exact, percent-encoded, JSON-escaped, and URL userinfo) and the `api_key=` query form in any URL echoed in errors, logs, or previews. Settings and credential payloads are also redacted by field name: `api_key`, `comicvine_api_key`, `password`, `api_token`, `username`, `email`, `auth_username`, `proxy_username`, and the same names with common spellings of token and password. `KAPOWARR_URL` rejects userinfo, query strings, fragments, and a path that is or ends with `/api`.

Live check on V1.3.2: missing key, wrong key, `X-Api-Key`, `Authorization: Bearer`, and a JSON `api_key` body are HTTP 401 `ApiKeyInvalid`. The query parameter and a form field are HTTP 200. The wrong key is not echoed.

## Setup

```bash
npm install
npm run ci
npm start
npm run start:http
```

`npm start` speaks stdio. `npm run start:http` serves Streamable HTTP at `http://127.0.0.1:8787/mcp` and `GET /health`. HTTP mode has no authentication of its own. Keep it on localhost.

The API key is in Kapowarr under Settings, General.

```json
{
  "mcpServers": {
    "kapowarr": {
      "command": "node",
      "args": ["dist/index.js"],
      "env": {
        "KAPOWARR_URL": "http://127.0.0.1:5656",
        "KAPOWARR_API_KEY_FILE": "/path/to/kapowarr-api-key",
        "KAPOWARR_ALLOW_WRITES": "false"
      }
    }
  }
}
```

Do not append `/api` to `KAPOWARR_URL`. The client adds `/api/...`. A `url_base` prefix such as `http://127.0.0.1:5656/comics` is kept.

```bash
docker build -t kapowarr-mcp .
docker run -p 127.0.0.1:8787:8787 \
  -e KAPOWARR_URL=http://127.0.0.1:5656 \
  -e KAPOWARR_API_KEY_FILE=/run/secrets/kapowarr-api-key \
  -e KAPOWARR_ALLOW_WRITES=false \
  kapowarr-mcp
```

Do not put secrets in the image. The image is the connector only. It does not run Kapowarr.

```bash
npm run gen:operations
node scripts/gen-operations.mjs --check
node scripts/gen-operations.mjs --source-root /path/to/Kapowarr --check
```

`--source-root` checks the pinned file hashes. It does not rewrite the inventory and it does not copy those files into this package.

`scripts/live-check.mjs` talks to the built server over stdio. It expects Kapowarr on `http://127.0.0.1:18585` and the key file from the loopback harness. It prints pass or fail lines only, and it redacts the key. It does not run inside `npm run ci`. See `LIVE-CHECK.md`.

## Config

| Variable                 | Meaning                                                                                                   |
| ------------------------ | --------------------------------------------------------------------------------------------------------- |
| `KAPOWARR_URL`           | Required. `http` or `https` origin, or that origin plus a `url_base` prefix. No userinfo, query, or hash. |
| `KAPOWARR_API_KEY`       | API key. Minimum 8 characters. Kapowarr generates 32 hex characters.                                      |
| `KAPOWARR_API_KEY_FILE`  | Preferred. Mode 0600. Wins over the inline key.                                                           |
| `KAPOWARR_ALLOW_WRITES`  | Must be the exact string `true` before a confirmed write is sent. `TRUE`, `1`, and empty are dry-runs.    |
| `KAPOWARR_PER_MINUTE`    | Local request budget. Default 30. Range 1–10000. Cache hits do not spend it. Live-check sets 600.         |
| `KAPOWARR_TIMEOUT_MS`    | Upstream timeout. Default 20000. Range 100–120000.                                                        |
| `KAPOWARR_CACHE_TTL_SEC` | Read cache TTL. Default 0. Range 0–86400. Writes clear the cache.                                         |
| `KAPOWARR_CONTACT`       | Contact token in the User-Agent. Must not contain the API key.                                            |
| `MCP_TRANSPORT`          | `stdio` or `http`. `--http` overrides.                                                                    |
| `PORT`                   | HTTP port. Default 8787.                                                                                  |

Invalid values are reported by field name and issue code. The rejected value is not included.

Calls go to paths from the operations registry. Success bodies are `{ "error": null, "result": ... }`. The client unwraps `result`. A 2xx body whose `error` is a string is an upstream failure. HTTP 400 and 422 are input errors. 401 is unauthorized. 403 is forbidden. 404 is not found. 429 and Kapowarr's own 509 are rate limits. There are no retries. Redirects are refused. HTML and empty bodies are refused.

## Writes

Every write needs `confirm: true` and `KAPOWARR_ALLOW_WRITES` exactly `true`. Otherwise the tool returns a dry-run preview and sends nothing. The string `"true"` is not a boolean and is rejected. Unknown fields, and fields that belong to a different action, are rejected before any HTTP call. A `confirm` field on a read action is rejected.

`test` on an indexer or an external client is a gated write because it contacts that service. It does not save. `run` on a task can search, rename, or convert. Download actions queue a link. `shutdown`, `restart`, and `rotate_key` are destructive.

## Tools

Fourteen action-field tools. `action` selects the operation. `(w)` is a write. `(d)` is a destructive write. 88 actions. 45 writes. 23 destructive.

| Tool                 | Actions                                                                                                                                                          |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `kapowarr_system`    | `about`, `status`, `clear_status` (w), `public`, `auth_check`, `formats`, `shutdown` (d), `restart` (d)                                                          |
| `kapowarr_volumes`   | `list`, `get`, `stats`, `search_comicvine`, `preview_folder`, `add` (w), `update` (w), `delete` (d)                                                              |
| `kapowarr_issues`    | `get`, `update` (w), `preview_rename`, `preview_convert`, `manual_search`, `download` (d)                                                                        |
| `kapowarr_files`     | `get`, `delete` (d), `preview_rename`, `preview_convert`, `matches`, `update_matches` (w), `manual_search`, `download` (d)                                       |
| `kapowarr_folders`   | `list`, `add` (w), `get`, `update` (w), `delete` (d)                                                                                                             |
| `kapowarr_queue`     | `list`, `get`, `clear` (d), `move` (w), `remove` (d), `history`, `clear_history` (d), `empty_folder` (d)                                                         |
| `kapowarr_tasks`     | `list`, `get`, `history`, `clear_history` (d), `planning`, `update_planning` (w), `run` (d), `cancel` (d)                                                        |
| `kapowarr_blocklist` | `list`, `get`, `add` (w), `remove` (d), `clear` (d)                                                                                                              |
| `kapowarr_settings`  | `get`, `update` (w), `reset` (w), `rotate_key` (d), `backups`, `restore_backup` (d)                                                                              |
| `kapowarr_library`   | `propose`, `import` (w)                                                                                                                                          |
| `kapowarr_indexers`  | `list`, `add` (w), `options`, `test` (w), `get`, `update` (w), `delete` (d)                                                                                      |
| `kapowarr_clients`   | `list_credentials`, `add_credential` (w), `get_credential`, `delete_credential` (d), `list`, `add` (w), `options`, `test` (w), `get`, `update` (w), `delete` (d) |
| `kapowarr_mappings`  | `list`, `add` (w), `get`, `update` (w), `delete` (d)                                                                                                             |
| `kapowarr_editor`    | `run` (d)                                                                                                                                                        |

There is no issue-list route. `kapowarr_volumes` `get` returns the volume with its issues and files. Rename and convert GET routes are previews. The actual rename or convert is `kapowarr_tasks` `run` with a command such as `mass_rename` or `mass_convert`.

`add` on a volume requires `auto_search` (`true` or `false`). Kapowarr's own default would queue a search. Adding a volume needs ComicVine. `search_comicvine` is a read. Without `comicvine_api_key` in settings it returns HTTP 400 `InvalidKeyValue`.

Task `cmd` values: `auto_search`, `auto_search_issue`, `refresh_and_scan`, `mass_rename`, `mass_rename_issue`, `mass_convert`, `mass_convert_issue`, `update_all`, `backup_db`, `rss_sync`.

Library list `sort`: `title`, `year`, `volume_number`, `recently_added`, `publisher`, `wanted`, `recently_released`. `filter`: `wanted`, `monitored`.

Credential `source`: `mega`, `pixeldrain`. External clients return passwords and tokens; those fields are redacted on the way out.

Mass editor JSON uses the key `action`. The tool field is `editor_action` so it does not collide with the MCP action. The handler sends it as `action`. `editor_action` values include `delete`, `root_folder`, `rename`, `update`, `search`, `convert`, `unmonitor`, `monitor`, `monitoring_scheme`, `file_date`, `file_permissions`, `file_ownership`.

Volume `delete` requires query `delete_folder` `true` or `false`.

## Examples

Read the version:

```json
{ "action": "about" }
```

Tool: `kapowarr_system`. The live V1.3.2 payload has `"version": "V1.3.2"`.

List the library (empty result is `{ "items": [] }`):

```json
{ "action": "list" }
```

Tool: `kapowarr_volumes`.

Preview adding a root folder. Nothing is sent:

```json
{ "action": "add", "folder": "/comics" }
```

Tool: `kapowarr_folders`. The result has `executed: false` and `dry_run: true`.

Send it only when the directory already exists, `confirm` is boolean true, and `KAPOWARR_ALLOW_WRITES` is `true`:

```json
{ "action": "add", "folder": "/comics", "confirm": true }
```

## Coverage

116 method+path routes at the pin. 88 mapped. 28 excluded.

Excluded:

| Method    | Path                                                                                                                                                                                                                                                                                                                                                           | Why                                            |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| POST      | `/api/auth`                                                                                                                                                                                                                                                                                                                                                    | Returns the API key after a UI password check. |
| GET       | `/api/system/logs`                                                                                                                                                                                                                                                                                                                                             | Log file bytes.                                |
| GET, POST | `/api/system/database`                                                                                                                                                                                                                                                                                                                                         | SQLite download, or a multipart upload.        |
| GET       | `/api/system/database/backups/{b_idx}`                                                                                                                                                                                                                                                                                                                         | SQLite backup file.                            |
| GET       | `/api/volumes/{id}/cover`                                                                                                                                                                                                                                                                                                                                      | JPEG bytes.                                    |
| GET, POST | `/api/socket.io`                                                                                                                                                                                                                                                                                                                                               | Socket.IO. The handshake carries `api_key`.    |
| GET       | `/`, `/login`, `/add`, `/library-import`, `/volumes/{id}`, `/activity/queue`, `/activity/history`, `/activity/blocklist`, `/system/status`, `/system/tasks`, `/system/backups`, `/settings`, `/settings/mediamanagement`, `/settings/indexers`, `/settings/download`, `/settings/downloadclients`, `/settings/metadata`, `/settings/general`, `/manifest.json` | Built-in web UI.                               |
| GET       | `/static/{path}`                                                                                                                                                                                                                                                                                                                                               | Static UI files.                               |

## Rivals

Checked 2026-12-08. GitHub search for `kapowarr-mcp` returned no repository. npm has no `kapowarr-mcp` package (`npm view` is 404).

[bardesss/arr-mcp](https://github.com/bardesss/arr-mcp) (168 stars, updated 2026-12-06) is one MCP for a media stack. Its description lists Radarr, Sonarr, Whisparr, Lidarr, Prowlarr, Bazarr, Jellyfin, Emby, Plex, Seerr, SABnzbd, NZBGet, Transmission, qBittorrent, Deluge, Profilarr, Cleanuparr, Reclaimerr, Maintainerr, Dispatcharr, Shelfmark, Grimmory, and SuggestArr. Kapowarr is not in that list.

The [arr-mcps](https://github.com/arr-mcps) org has 25 repositories, including `mylar3-mcp` and `komga-mcp`, and no `kapowarr-mcp`. `mylar3-mcp` is the nearest comic-manager MCP. It talks to Mylar3, a different application.

[Izakun/n8n-nodes-kapowarr](https://github.com/Izakun/n8n-nodes-kapowarr) (npm `n8n-nodes-kapowarr` 0.1.1) is an n8n node, not an MCP server.

## License

MIT. Copyright (c) 2026 Issah Abubakari. See `LICENSE`.
