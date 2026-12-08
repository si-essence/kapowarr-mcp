# Live check

Real Casvt/Kapowarr **V1.3.2**. Not a mock.

The release asset `Kapowarr-release.zip` (published 2026-09-14) was unpacked to `/workspace/tools/kapowarr/app`. sha256 of `frontend/api.py`, `backend/internals/server.py`, and `frontend/ui.py` matches the git blobs at commit `c191dda6617929c81292483a8cc07f631111dae2` (annotated tag object `d0d71168b3ab132429ad00138420820e491f13cb`). Python 3.13.5 venv at `/workspace/tools/kapowarr/venv` with `requirements.txt` installed. No Docker, no make, no apt, no sudo. `DATABASE_URL` unset.

Loopback only: `127.0.0.1:18585`. Data dir `/workspace/tools/kapowarr/runtime` (`db`, `logs`, `tmp`, `library`). Started with `KAPOWARR_RUN_MAIN=1` and `KAPOWARR_START_TYPE=130` so the CLI host and port flags apply in-process. The API key was read from `runtime/db/Kapowarr.db` (`config.key = api_key`) into `runtime/api.key` mode 0600. The key is not printed.

`/api/system/about` reports `version` `V1.3.2`, Python `3.13.5.final.0`, database version 51, host `127.0.0.1`, port 18585.

## Results

`scripts/live-check.mjs` was green three times, with `stop.sh` and `start.sh` between runs. Each run: **40 passed, 0 failed**.

Auth on `GET /api/system/about` and `POST /api/auth/check`:

| Probe                                               | HTTP | Body                                          |
| --------------------------------------------------- | ---- | --------------------------------------------- |
| No key                                              | 401  | `ApiKeyInvalid`                               |
| Wrong query key                                     | 401  | `ApiKeyInvalid` (the wrong key is not echoed) |
| `api_key` query                                     | 200  | `version` `V1.3.2`                            |
| `X-Api-Key` and `api_key` headers                   | 401  | `ApiKeyInvalid`                               |
| `Authorization: Bearer`                             | 401  | `ApiKeyInvalid`                               |
| JSON body `{ "api_key": ... }` on `/api/auth/check` | 401  | `ApiKeyInvalid`                               |
| Form field `api_key` on `/api/auth/check`           | 200  | `{ "error": null, "result": {} }`             |

Other live calls through the connector: about, public (`authentication_method` 0, no UI password), status, formats, auth check, empty volume list, stats, ComicVine search (HTTP 400 `InvalidKeyValue` on `comicvine_api_key`), folder-name preview `Live Check/Volume 01 (2020)`, settings with `api_key` and `comicvine_api_key` as `[redacted]` and `host` `127.0.0.1`, empty credentials, external clients, queue, tasks, task history, blocklist, and root folders.

Writes with `KAPOWARR_ALLOW_WRITES` unset: add-volume, shutdown, and `backup_db` stayed previews. Add-volume with `confirm: true` stayed blocked. Nothing was sent.

One safe write with `KAPOWARR_ALLOW_WRITES=true`: add root folder `/workspace/tools/kapowarr/runtime/library`, then delete it. The following get returned HTTP 404 `RootFolderNotFound`. The folder was removed again before the next run, so each of the three runs did the same add and delete.

No download was started. No ComicVine account was created. Adding a volume was not sent (preview and blocked only).

## Status codes

| Code | Live          | Where                                                                                                                                                                                                     |
| ---- | ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 200  | Real Kapowarr | Query key, form key, about, folder preview, root-folder add and delete.                                                                                                                                   |
| 400  | Real Kapowarr | `GET /api/volumes?sort=nope` is `InvalidKeyValue` on `sort`. ComicVine search with no `comicvine_api_key` is `InvalidKeyValue` on `comicvine_api_key`. The tool surfaces `[input] kapowarr-mcp HTTP 400`. |
| 401  | Real Kapowarr | Missing key, wrong key, header, bearer, JSON body. Envelope `ApiKeyInvalid`.                                                                                                                              |
| 404  | Real Kapowarr | `GET /api/does-not-exist` is `NotFound`. Deleted root folder is `RootFolderNotFound`.                                                                                                                     |
| 405  | Real Kapowarr | `POST /api/system/about` is `MethodNotAllowed`.                                                                                                                                                           |
| 403  | Simulated     | Vitest. Kapowarr V1.3.2 does not emit 403.                                                                                                                                                                |
| 422  | Simulated     | Vitest. Kapowarr V1.3.2 does not emit 422.                                                                                                                                                                |
| 429  | Simulated     | Vitest. Not retried. Kapowarr's own rate limit is HTTP 509 (`MetadataSourceRateLimitReached`, `DownloadServiceRateLimitReached`). 509 is mapped and not retried. It was not forced live.                  |

## Rerun

```bash
/workspace/tools/kapowarr/stop.sh
/workspace/tools/kapowarr/start.sh
cd /workspace/connectors/kapowarr
npm run build
node scripts/live-check.mjs
/workspace/tools/kapowarr/stop.sh
```

`npm run ci` and `npm run format:check` do not start Kapowarr.

## Not covered live

Adding a volume (needs a ComicVine id and a ComicVine API key). Real downloads. Shutdown and restart. API key rotation. Database restore. Indexer and external-client test calls (they contact another host). HTTP 403, 422, 429, and 509.
