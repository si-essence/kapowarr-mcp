import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";
import { API_KEY, OTHER_KEY } from "./harness.js";

const base: NodeJS.ProcessEnv = {
  KAPOWARR_URL: "http://127.0.0.1:18585",
  KAPOWARR_API_KEY: API_KEY,
};

describe("config", () => {
  it("requires the instance URL and the API key", () => {
    expect(() => loadConfig({}, [])).toThrow(/KAPOWARR_URL/);
    expect(() => loadConfig({ KAPOWARR_URL: base["KAPOWARR_URL"] }, [])).toThrow(
      /KAPOWARR_API_KEY/,
    );
    expect(() => loadConfig({ ...base, KAPOWARR_API_KEY: "short" }, [])).toThrow(
      /too_small|invalid/,
    );
  });

  it("rejects userinfo, a query string, and a URL that already ends in /api", () => {
    expect(() =>
      loadConfig({ ...base, KAPOWARR_URL: "http://user:pass@127.0.0.1:18585" }, []),
    ).toThrow(/userinfo/);
    expect(() => loadConfig({ ...base, KAPOWARR_URL: "http://127.0.0.1:18585/api" }, [])).toThrow(
      /api_prefix/,
    );
    expect(() =>
      loadConfig({ ...base, KAPOWARR_URL: "http://127.0.0.1:18585?api_key=abc" }, []),
    ).toThrow(/query_or_hash/);
  });

  it("keeps an optional url_base and treats only the exact string true as writes", () => {
    expect(loadConfig({ ...base, KAPOWARR_ALLOW_WRITES: "TRUE" }, []).allowWrites).toBe(false);
    expect(loadConfig({ ...base, KAPOWARR_ALLOW_WRITES: "1" }, []).allowWrites).toBe(false);
    expect(loadConfig({ ...base, KAPOWARR_ALLOW_WRITES: "true" }, []).allowWrites).toBe(true);
    const config = loadConfig({ ...base, KAPOWARR_URL: "http://127.0.0.1:18585/kapowarr/" }, []);
    expect(config.baseUrl).toBe("http://127.0.0.1:18585/kapowarr");
    expect(config.cacheTtlSec).toBe(0);
    expect(config.port).toBe(8787);
  });

  it("prefers a mode 0600 key file and still redacts an unused inline key", () => {
    const dir = mkdtempSync(join(tmpdir(), "kapowarr-key-"));
    const file = join(dir, "key");
    writeFileSync(file, `${OTHER_KEY}\n`);
    chmodSync(file, 0o600);
    const config = loadConfig(
      { ...base, KAPOWARR_API_KEY: API_KEY, KAPOWARR_API_KEY_FILE: file },
      [],
    );
    expect(config.secret).toBe(OTHER_KEY);
    expect(config.redactSecrets).toContain(API_KEY);
    expect(config.redactSecrets).toContain(OTHER_KEY);
  });

  it("rejects a key file that is group or world readable", () => {
    const dir = mkdtempSync(join(tmpdir(), "kapowarr-loose-"));
    const file = join(dir, "key");
    writeFileSync(file, `${OTHER_KEY}\n`);
    chmodSync(file, 0o644);
    expect(() => loadConfig({ ...base, KAPOWARR_API_KEY_FILE: file }, [])).toThrow(/permissions/);
  });

  it("rejects a URL or contact that contains the key", () => {
    const plain = "kapowarr-secret-key";
    expect(() =>
      loadConfig({ KAPOWARR_URL: `http://127.0.0.1:18585/${plain}`, KAPOWARR_API_KEY: plain }, []),
    ).toThrow(/contains_secret/);
    expect(() =>
      loadConfig(
        { KAPOWARR_URL: base["KAPOWARR_URL"], KAPOWARR_API_KEY: plain, KAPOWARR_CONTACT: plain },
        [],
      ),
    ).toThrow(/contains_secret/);
  });
});
