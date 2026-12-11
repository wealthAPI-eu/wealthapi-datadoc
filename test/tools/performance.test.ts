import { describe, it, expect } from "vitest";
import { emptyPerformanceMessage, performanceBody, performanceRow } from "../../src/tools/performance.js";
import type { PerformanceRequest } from "../../src/tools/performance.js";

const request: PerformanceRequest = {
  accountIds: [1000003],
  startDate: "2024-01-01",
  interval: "month",
  includeCash: true,
  includeDividends: false,
  assetClasses: ["22_etf"],
  intervalPosition: "last",
};

describe("performanceBody", () => {
  it("performanceBody passes the calculation settings in the params list", () => {
    expect(performanceBody(request, "2026-10-07").cashFlowAndPerformanceStatisticsParamsList).toEqual([
      { includeCash: true, includeDividends: false, assetClasses: ["22_etf"] },
    ]);
  });

  it("performanceBody passes the interval position at the top level", () => {
    expect(performanceBody(request, "2026-10-07").intervalPosition).toBe("last");
  });

  it("performanceBody ends today when no end date is given", () => {
    expect(performanceBody(request, "2026-10-07").endDate).toBe("2026-10-07");
  });

  it("performanceBody sends an empty asset class filter when none is given", () => {
    const body = performanceBody({ ...request, assetClasses: undefined }, "2026-10-07");
    expect(body.cashFlowAndPerformanceStatisticsParamsList[0].assetClasses).toEqual([]);
  });
});

describe("performanceRow", () => {
  it("performanceRow prints purchase value, cash flow sum and cash balance", () => {
    const row = performanceRow({
      date: "2026-09-30",
      twror: 1.1,
      currentMarketValue: 12000,
      purchaseValue: 10000,
      cashFlow: 500,
      cashFlowSum: 9500,
      cashBalance: 250,
    });
    expect(row).toEqual([
      "2026-09-30", "+10.00%", "12,000.00 EUR", "10,000.00 EUR",
      "500.00 EUR", "9,500.00 EUR", "250.00 EUR",
    ]);
  });

  it("performanceRow renders an em dash for fields the API left out", () => {
    expect(performanceRow({ date: "2026-09-30", twror: 1 }).slice(2)).toEqual(Array(5).fill("—"));
  });
});

describe("emptyPerformanceMessage", () => {
  it("emptyPerformanceMessage explains that includeCash and assetClasses cannot be combined", () => {
    expect(emptyPerformanceMessage({ includeCash: true, assetClasses: ["22_etf"] })).toContain("Drop one of the two");
  });

  it("emptyPerformanceMessage stays short without that combination", () => {
    expect(emptyPerformanceMessage({ includeCash: true, assetClasses: [] })).toBe("No performance data returned.");
  });
});
