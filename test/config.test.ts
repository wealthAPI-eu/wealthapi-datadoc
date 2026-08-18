import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const ORIGINAL_ENV = { ...process.env };

async function freshConfig() {
  vi.resetModules();
  return import("../src/config.js");
}

function clearAuthEnv(): void {
  delete process.env.API_TOKEN;
  delete process.env.BEARER_TOKEN;
  delete process.env.SUPPORT_USER_EMAIL;
  delete process.env.SUPPORT_USER_PASSWORD;
}

describe("config credential resolution", () => {
  beforeEach(() => {
    clearAuthEnv();
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  it("reads a valid API token", async () => {
    process.env.API_TOKEN = "wapi_key_abc";
    const { config } = await freshConfig();
    expect(config.apiToken).toBe("wapi_key_abc");
  });

  it("treats an unsubstituted ${...} placeholder as unset", async () => {
    process.env.API_TOKEN = "${user_config.api_token}";
    process.env.BEARER_TOKEN = "jwt-bearer";
    const { config } = await freshConfig();
    expect(config.apiToken).toBeNull();
    expect(config.bearerToken).toBe("jwt-bearer");
  });

  it("treats an empty string credential as unset", async () => {
    process.env.API_TOKEN = "";
    process.env.BEARER_TOKEN = "jwt-bearer";
    const { config } = await freshConfig();
    expect(config.apiToken).toBeNull();
  });

  it("throws when no credentials are provided", async () => {
    await expect(freshConfig()).rejects.toThrow(/API_TOKEN|BEARER_TOKEN|SUPPORT_USER/);
  });
});
