import { describe, expect, it } from "vitest";
import { createSecretScope, redact, redactUnknown, REDACTED } from "../src/redact.js";
import { API_KEY } from "./harness.js";

describe("credential redaction", () => {
  it("masks the API key exact, percent-encoded, JSON-escaped, userinfo, and api_key query form", () => {
    const scope = createSecretScope([API_KEY]);
    const escaped = JSON.stringify(API_KEY).slice(1, -1);
    const encoded = encodeURIComponent(API_KEY);
    const text = [
      `exact ${API_KEY}`,
      `enc ${encoded}`,
      `json ${escaped}`,
      `user https://user:${encoded}@kapowarr.example/api`,
      `see http://127.0.0.1:18585/api/system/about?api_key=${encoded}&x=1`,
      `also ?api_key=${API_KEY}`,
    ].join(" ");
    const shown = redact(text, scope.maskable);
    expect(shown).not.toContain(API_KEY);
    expect(shown).not.toContain(encoded);
    expect(shown).not.toContain(escaped);
    expect(shown).toContain(`${REDACTED}@`);
    expect(shown).toContain(`api_key=${REDACTED}`);
    expect(shown).not.toMatch(/api_key=[^&\s#]*key/i);
  });

  it("redacts settings and download-client credentials by field name", () => {
    const scope = createSecretScope([API_KEY]);
    const payload = {
      api_key: API_KEY,
      comicvine_api_key: "cv-secret-key-0123456789",
      auth_password: "********",
      proxy_password: "proxy-secret-value",
      username: "mega-user-name",
      email: "reader@example.com",
      auth_username: "ui-user",
      proxy_username: "proxy-user",
      password: "mega-password-value",
      api_token: "client-api-token-99",
      title: "kept",
      note: `echo ${API_KEY} and http://h/api?api_key=${API_KEY}`,
    };
    const shown = JSON.stringify(redactUnknown(payload, scope));
    expect(shown).not.toContain(API_KEY);
    expect(shown).not.toContain("cv-secret-key-0123456789");
    expect(shown).not.toContain("proxy-secret-value");
    expect(shown).not.toContain("mega-user-name");
    expect(shown).not.toContain("reader@example.com");
    expect(shown).not.toContain("ui-user");
    expect(shown).not.toContain("proxy-user");
    expect(shown).not.toContain("mega-password-value");
    expect(shown).not.toContain("client-api-token-99");
    expect(shown).toContain("kept");
    expect(shown).toContain(REDACTED);
  });
});
