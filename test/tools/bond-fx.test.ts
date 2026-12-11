import { describe, it, expect } from "vitest";
import { foreignQuoteCurrency, purchaseDate, fxExplainsRatio, fetchPurchaseFx } from "../../src/tools/bond-fx.js";
import type { ApiClient } from "../../src/api/client.js";
import type { InvestmentV2 } from "../../src/api/types.js";

const usdQuotedBond: InvestmentV2 = {
  id: 3,
  name: "Nov 2032",
  type: "31_bond",
  currency: "EUR",
  quoteNotation: "PERCENT",
  quoteAndValuation: { quote: { currency: "USD" } },
  timestamps: { createdAt: "2025-10-31T15:13:27+0000" },
};

const usdToEur = { from: "USD", to: "EUR", date: "2025-10-31", rate: 0.866761 };

function clientReturning(rate: number, calls: unknown[] = []): ApiClient {
  return {
    getAnonymous: async (path: string, params: unknown) => {
      calls.push({ path, params });
      return { from: "USD", to: "EUR", date: "2025-10-31", rate };
    },
  } as unknown as ApiClient;
}

describe("foreignQuoteCurrency", () => {
  it("foreignQuoteCurrency returns the quote currency of a PERCENT bond stored in another currency", () => {
    expect(foreignQuoteCurrency(usdQuotedBond)).toBe("USD");
  });

  it("foreignQuoteCurrency ignores a bond quoted in its own currency", () => {
    expect(foreignQuoteCurrency({ ...usdQuotedBond, quoteAndValuation: { quote: { currency: "EUR" } } })).toBeUndefined();
  });

  it("foreignQuoteCurrency ignores non-PERCENT notation", () => {
    expect(foreignQuoteCurrency({ ...usdQuotedBond, quoteNotation: "CURRENCY" })).toBeUndefined();
  });
});

describe("purchaseDate", () => {
  it("purchaseDate returns the creation day of the investment", () => {
    expect(purchaseDate(usdQuotedBond)).toBe("2025-10-31");
  });
});

describe("fxExplainsRatio", () => {
  it("fxExplainsRatio accepts a ratio within 3% of the rate", () => {
    expect(fxExplainsRatio("0.8623", usdToEur)).toBe(true);
  });

  it("fxExplainsRatio rejects a ratio far from the rate", () => {
    expect(fxExplainsRatio("0.5000", usdToEur)).toBe(false);
  });

  it("fxExplainsRatio rejects an empty ratio", () => {
    expect(fxExplainsRatio("—", usdToEur)).toBe(false);
  });
});

describe("fetchPurchaseFx", () => {
  it("fetchPurchaseFx asks for the quote-to-investment rate on the purchase date", async () => {
    const calls: unknown[] = [];
    const fx = await fetchPurchaseFx(clientReturning(0.866761, calls), usdQuotedBond);
    expect(fx).toEqual(usdToEur);
    expect(calls).toEqual([{ path: "/v1/exchangeRates", params: { from: "USD", to: "EUR", date: "2025-10-31" } }]);
  });

  it("fetchPurchaseFx skips investments quoted in their own currency", async () => {
    const calls: unknown[] = [];
    await fetchPurchaseFx(clientReturning(1, calls), { ...usdQuotedBond, quoteNotation: "CURRENCY" });
    expect(calls).toEqual([]);
  });

  it("fetchPurchaseFx returns undefined when the rate lookup fails", async () => {
    const failing = { getAnonymous: async () => { throw new Error("down"); } } as unknown as ApiClient;
    expect(await fetchPurchaseFx(failing, usdQuotedBond)).toBeUndefined();
  });
});
