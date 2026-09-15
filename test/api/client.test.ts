import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { AuthManager } from "../../src/api/auth.js";

function buildUrl(
  baseUrl: string,
  path: string,
  params?: Record<string, string | number | boolean | string[] | number[] | undefined>,
): string {
  const url = new URL(`${baseUrl}${path}`);

  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value === undefined || value === null) continue;

      if (Array.isArray(value)) {
        for (const item of value) {
          url.searchParams.append(key, String(item));
        }
      } else {
        url.searchParams.append(key, String(value));
      }
    }
  }

  return url.toString();
}

const BASE = "https://sandbox.wealthapi.eu/api";

describe("buildUrl", () => {
  it("builds a simple URL without params", () => {
    expect(buildUrl(BASE, "/v1/accounts")).toBe(
      "https://sandbox.wealthapi.eu/api/v1/accounts",
    );
  });

  it("appends scalar params", () => {
    const url = buildUrl(BASE, "/v1/bookings", { minDate: "2024-01-01", perPage: 100 });
    expect(url).toContain("minDate=2024-01-01");
    expect(url).toContain("perPage=100");
  });

  it("appends array params as repeated keys", () => {
    const url = buildUrl(BASE, "/v1/investments", { accountId: [1, 2, 3] });
    expect(url).toContain("accountId=1");
    expect(url).toContain("accountId=2");
    expect(url).toContain("accountId=3");
  });

  it("skips undefined params", () => {
    const url = buildUrl(BASE, "/v1/test", { a: "yes", b: undefined });
    expect(url).toContain("a=yes");
    expect(url).not.toContain("b=");
  });

  it("handles boolean params", () => {
    const url = buildUrl(BASE, "/v1/test", { includeHistoric: true });
    expect(url).toContain("includeHistoric=true");
  });

  it("handles empty params object", () => {
    expect(buildUrl(BASE, "/v1/test", {})).toBe(
      "https://sandbox.wealthapi.eu/api/v1/test",
    );
  });
});

describe("getAnonymous", () => {
  let ApiClient: typeof import("../../src/api/client.js").ApiClient;
  let sent: Record<string, string>;

  beforeEach(async () => {
    process.env.API_TOKEN = "configured-token";
    vi.resetModules();
    ({ ApiClient } = await import("../../src/api/client.js"));

    sent = {};
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      sent = init.headers as Record<string, string>;
      return new Response("{}", { status: 200 });
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.API_TOKEN;
  });

  function client(userToken: string | null): InstanceType<typeof ApiClient> {
    return new ApiClient({
      getCurrentUserToken: () => userToken,
      getAdminToken: async () => "admin-token",
      getImpersonationHeaders: () => ({ "X-On-Behalf-Of-User": "503389" }),
    } as unknown as AuthManager);
  }

  it("getAnonymous omits the Authorization header", async () => {
    await client("user-token").getAnonymous("/v1/exchangeRates");

    expect(sent["Authorization"]).toBeUndefined();
  });

  it("getAnonymous omits the impersonation headers", async () => {
    await client("user-token").getAnonymous("/v1/exchangeRates");

    expect(sent["X-On-Behalf-Of-User"]).toBeUndefined();
  });

  it("getAnonymous succeeds when no user is impersonated", async () => {
    await expect(client(null).getAnonymous("/v1/exchangeRates")).resolves.toEqual({});
  });

  it("get sends the Authorization header", async () => {
    await client("user-token").get("/v1/historicQuotes");

    expect(sent["Authorization"]).toBe("Bearer user-token");
  });

  it("get rejects when no user is impersonated", async () => {
    await expect(client(null).get("/v1/historicQuotes")).rejects.toThrow(
      "No user is currently impersonated",
    );
  });
});
