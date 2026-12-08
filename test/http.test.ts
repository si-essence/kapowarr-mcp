import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ConnectorError } from "../src/errors.js";
import { API_KEY, envelope, jsonResponse, requestUrl, runtimeFor } from "./harness.js";

describe("HttpClient", () => {
  it("sends api_key as a query parameter and does not send an Authorization header", async () => {
    const fetchImpl = vi.fn<typeof fetch>((input, init) => {
      const headers = new Headers(init?.headers);
      const url = requestUrl(input);
      expect(headers.get("authorization")).toBeNull();
      expect(url).toContain("api_key=");
      expect(url).toContain(encodeURIComponent(API_KEY));
      expect(init?.redirect).toBe("manual");
      expect(headers.get("accept")).toBe("application/json");
      return Promise.resolve(envelope({ version: "1.3.2" }));
    });
    const runtime = runtimeFor(fetchImpl);
    const body = await runtime.client.getJson(
      { path: "api/system/about", query: { sort: "title" }, ttlSec: 0 },
      z.object({ version: z.string() }),
    );
    expect(body.version).toBe("1.3.2");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("keeps the API key out of the cache key", async () => {
    const fetchImpl = vi.fn<typeof fetch>(() => Promise.resolve(envelope({ version: "1.3.2" })));
    const runtime = runtimeFor(fetchImpl, { KAPOWARR_CACHE_TTL_SEC: "60" });
    await runtime.client.getJson(
      { path: "api/system/about", query: undefined, ttlSec: 60 },
      z.unknown(),
    );
    await runtime.client.getJson(
      { path: "api/system/about", query: undefined, ttlSec: 60 },
      z.unknown(),
    );
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("unwraps a null error and rejects a success body that still names an error", async () => {
    const fetchImpl = vi.fn<typeof fetch>(() =>
      Promise.resolve(envelope({}, "VolumeNotFound", 200)),
    );
    const runtime = runtimeFor(fetchImpl);
    await expect(
      runtime.client.getJson({ path: "api/volumes/1", query: undefined, ttlSec: 0 }, z.unknown()),
    ).rejects.toMatchObject({ code: "upstream" });
  });

  it("maps 400, 401, 403, 404, 422, 429, and 509 once and does not retry", async () => {
    const encoded = encodeURIComponent(API_KEY);
    const cases: { status: number; body: unknown; code: string }[] = [
      {
        status: 400,
        body: {
          error: "InvalidKeyValue",
          result: { key: "sort", value: API_KEY, note: `http://h/api?api_key=${encoded}` },
        },
        code: "input",
      },
      {
        status: 401,
        body: { error: "ApiKeyInvalid", result: { echo: `api_key=${API_KEY}` } },
        code: "unauthorized",
      },
      { status: 403, body: { error: "Forbidden", result: {} }, code: "forbidden" },
      {
        status: 404,
        body: { error: "VolumeNotFound", result: { volume_id: 9 } },
        code: "not_found",
      },
      {
        status: 422,
        body: { error: "Unprocessable", result: { api_key: API_KEY } },
        code: "input",
      },
      { status: 429, body: { error: "TooManyRequests", result: {} }, code: "rate_limit" },
      {
        status: 509,
        body: { error: "MetadataSourceRateLimitReached", result: {} },
        code: "rate_limit",
      },
    ];
    for (const item of cases) {
      const fetchImpl = vi.fn<typeof fetch>(() =>
        Promise.resolve(jsonResponse(item.body, item.status)),
      );
      const runtime = runtimeFor(fetchImpl);
      try {
        await runtime.client.getJson(
          { path: "api/system/about", query: undefined, ttlSec: 0 },
          z.unknown(),
        );
        throw new Error(`expected ${item.status}`);
      } catch (error) {
        expect(error).toBeInstanceOf(ConnectorError);
        if (!(error instanceof ConnectorError)) throw error;
        expect(error.code).toBe(item.code);
        expect(error.message).toContain(`HTTP ${item.status}`);
        expect(error.message).not.toContain(API_KEY);
        expect(error.message).not.toContain(encoded);
        expect(error.message).not.toContain(`api_key=${API_KEY}`);
      }
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    }
  });

  it("refuses a redirect and does not put the key in a JSON body", async () => {
    const redirect = vi.fn<typeof fetch>(() =>
      Promise.resolve(jsonResponse({ error: null, result: {} }, 302)),
    );
    const runtime = runtimeFor(redirect);
    await expect(
      runtime.client.getJson(
        { path: "api/system/about", query: undefined, ttlSec: 0 },
        z.unknown(),
      ),
    ).rejects.toMatchObject({ code: "upstream" });
    expect(redirect).toHaveBeenCalledTimes(1);

    const blocked = vi.fn<typeof fetch>(() => Promise.resolve(envelope({})));
    const writing = runtimeFor(blocked);
    await expect(
      writing.client.postJson(
        {
          path: "api/credentials",
          query: undefined,
          body: { password: API_KEY },
          headers: undefined,
        },
        z.unknown(),
      ),
    ).rejects.toMatchObject({ code: "config" });
    expect(blocked).not.toHaveBeenCalled();
  });
});
