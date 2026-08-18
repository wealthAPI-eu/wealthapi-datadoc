import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const ORIGINAL_ENV = { ...process.env };

async function freshAuthManager(): Promise<{
  AuthManager: typeof import("../../src/api/auth.js").AuthManager;
}> {
  vi.resetModules();
  const mod = await import("../../src/api/auth.js");
  return { AuthManager: mod.AuthManager };
}

function clearAuthEnv(): void {
  delete process.env.API_TOKEN;
  delete process.env.BEARER_TOKEN;
  delete process.env.SUPPORT_USER_EMAIL;
  delete process.env.SUPPORT_USER_PASSWORD;
}

describe("AuthManager — API token mode", () => {
  beforeEach(() => {
    clearAuthEnv();
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  it("uses the static API token as the admin token without logging in", async () => {
    process.env.API_TOKEN = "wapi_key_static123";
    const { AuthManager } = await freshAuthManager();
    const auth = new AuthManager();

    await expect(auth.getAdminToken()).resolves.toBe("wapi_key_static123");
  });

  it("impersonates without a network call and returns the static token", async () => {
    process.env.API_TOKEN = "wapi_key_static123";
    const { AuthManager } = await freshAuthManager();
    const auth = new AuthManager();

    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    const result = await auth.impersonateUser(42);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result).toEqual({ token: "wapi_key_static123", directTokenMode: false });
    expect(auth.activeUserId).toBe(42);
    expect(auth.getCurrentUserToken()).toBe("wapi_key_static123");

    vi.unstubAllGlobals();
  });

  it("conveys the active user via the X-On-Behalf-Of-User header", async () => {
    process.env.API_TOKEN = "wapi_key_static123";
    const { AuthManager } = await freshAuthManager();
    const auth = new AuthManager();

    expect(auth.getImpersonationHeaders()).toEqual({});

    await auth.impersonateUser(42);
    expect(auth.getImpersonationHeaders()).toEqual({ "X-On-Behalf-Of-User": "42" });
  });

  it("API token takes precedence over a bearer token", async () => {
    process.env.API_TOKEN = "wapi_key_static123";
    process.env.BEARER_TOKEN = "jwt-bearer";
    const { AuthManager } = await freshAuthManager();
    const auth = new AuthManager();

    await expect(auth.getAdminToken()).resolves.toBe("wapi_key_static123");
  });

  it("warns when the API token is missing the wapi_key_ prefix", async () => {
    process.env.API_TOKEN = "looks-like-a-jwt";
    vi.resetModules();
    const { logger } = await import("../../src/util/logger.js");
    const warnSpy = vi.spyOn(logger, "warn");
    const { AuthManager } = await import("../../src/api/auth.js");

    new AuthManager();

    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("does not start with"),
    );
    warnSpy.mockRestore();
  });
});

describe("AuthManager — non-API-token modes leave headers empty", () => {
  beforeEach(() => {
    clearAuthEnv();
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  it("returns no impersonation headers in bearer token mode", async () => {
    process.env.BEARER_TOKEN = "jwt-bearer";
    const { AuthManager } = await freshAuthManager();
    const auth = new AuthManager();

    expect(auth.getImpersonationHeaders()).toEqual({});
  });
});
