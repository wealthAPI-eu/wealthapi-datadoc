import { describe, it, expect } from "vitest";
import { resolveTickers } from "../../src/api/ticker-lookup.js";
import type { ApiClient } from "../../src/api/client.js";
import type { InvestmentV2 } from "../../src/api/types.js";

function clientReturning(investments: Partial<InvestmentV2>[], captured: Record<string, unknown> = {}): ApiClient {
  return {
    get: async (_path: string, params: Record<string, unknown>) => {
      Object.assign(captured, params);
      return { investments };
    },
  } as unknown as ApiClient;
}

describe("resolveTickers", () => {
  it("resolveTickers returns the ticker symbol of each investment", async () => {
    const client = clientReturning([
      { id: 1, name: "Apple", tickerSymbol: "AAPL" },
      { id: 2, name: "SAP", tickerSymbol: "SAP" },
    ]);

    const result = await resolveTickers(client);

    expect(result.tickers).toEqual(["AAPL", "SAP"]);
  });

  it("resolveTickers lists investments without a ticker symbol as skipped", async () => {
    const client = clientReturning([
      { id: 1, name: "Apple", tickerSymbol: "AAPL" },
      { id: 2, name: "Some Fund", isin: "DE0001234567" },
    ]);

    const result = await resolveTickers(client);

    expect(result.skipped).toEqual([{ name: "Some Fund", isin: "DE0001234567" }]);
  });

  it("resolveTickers treats a blank ticker symbol as missing", async () => {
    const client = clientReturning([{ id: 1, name: "Blank", tickerSymbol: "   " }]);

    const result = await resolveTickers(client);

    expect(result.tickers).toEqual([]);
    expect(result.skipped).toEqual([{ name: "Blank", isin: undefined }]);
  });

  it("resolveTickers keeps only the requested investment ids", async () => {
    const client = clientReturning([
      { id: 1, name: "Apple", tickerSymbol: "AAPL" },
      { id: 2, name: "SAP", tickerSymbol: "SAP" },
    ]);

    const result = await resolveTickers(client, [2]);

    expect(result.tickers).toEqual(["SAP"]);
  });

  it("resolveTickers deduplicates a ticker symbol held in two depots", async () => {
    const client = clientReturning([
      { id: 1, name: "Apple", tickerSymbol: "AAPL" },
      { id: 2, name: "Apple", tickerSymbol: "AAPL" },
    ]);

    const result = await resolveTickers(client);

    expect(result.tickers).toEqual(["AAPL"]);
  });

  it("resolveTickers maps each ticker symbol to the investment name", async () => {
    const client = clientReturning([{ id: 1, name: "Apple Inc.", tickerSymbol: "AAPL" }]);

    const result = await resolveTickers(client);

    expect(result.names).toEqual({ AAPL: "Apple Inc." });
  });

  it("resolveTickers passes the account ids as depotId", async () => {
    const captured: Record<string, unknown> = {};
    const client = clientReturning([], captured);

    await resolveTickers(client, undefined, [7335642]);

    expect(captured.depotId).toEqual([7335642]);
  });

  it("resolveTickers includes historic positions", async () => {
    const captured: Record<string, unknown> = {};
    const client = clientReturning([], captured);

    await resolveTickers(client);

    expect(captured.includeHistoric).toBe("true");
  });
});
