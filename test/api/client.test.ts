import { describe, it, expect } from "vitest";

// ApiClient.buildUrl is private — we test the URL construction logic
// directly to ensure array params and optional params serialize correctly.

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
