import { describe, it, expect } from "vitest";
import {
  holdingRow,
  quoteRow,
  reconciliationRow,
  detectReconciliationFlags,
  priceRatio,
} from "../../src/tools/investments.js";
import type { InvestmentV2 } from "../../src/api/types.js";

const diginex: InvestmentV2 = {
  id: 2000001,
  name: "DIGINEX",
  isin: "VGG2118M1096",
  type: "11_stock",
  currency: "EUR",
  quoteNotation: "NOMINAL",
  numberOfLots: 2108,
  numberOfLotsFromBank: 2108,
  purchasePrice: 0.456,
  purchasePriceFromBank: 7.602424,
  purchaseValue: 961.25,
  quoteAndValuation: {
    quote: { last: 0 },
    currentMarketValue: 961.25,
    returnOnInvestmentInPercent: 0,
  },
};

const healthy: InvestmentV2 = {
  id: 2000003,
  name: "Voestalpine",
  isin: "AT0000937503",
  type: "11_stock",
  currency: "EUR",
  quoteNotation: "NOMINAL",
  numberOfLots: 178,
  numberOfLotsFromBank: 178,
  purchasePrice: 151.25,
  purchasePriceFromBank: 150.43,
};

const manual: InvestmentV2 = {
  id: 999,
  name: "Manually entered",
  type: "11_stock",
  currency: "EUR",
  numberOfLots: 10,
  purchasePrice: 5,
};

describe("holdingRow", () => {
  it("prints purchaseValue alongside market value", () => {
    expect(holdingRow(diginex)).toContain("961.25 EUR");
  });

  it("prints quoteNotation so the caller does not guess it from the type", () => {
    expect(holdingRow(diginex)[4]).toBe("NOMINAL");
  });

  it("renders an em dash when quoteNotation is absent", () => {
    expect(holdingRow(manual)[4]).toBe("—");
  });
});

const usdHolding: InvestmentV2 = {
  ...healthy,
  id: 2000004,
  name: "Apple",
  currency: "USD",
  tickerSymbol: "US0378331005__USD@XNAS",
  hasValidTickerSymbol: true,
  quoteProvider: "tte",
  exchangeRate: 0.8612,
  purchaseValueAC: 1520.4,
  quoteAndValuation: {
    quote: {
      last: 225.1,
      lastDateTime: "2026-10-06T21:59:00.000+0000",
      isToday: false,
      stockExchangeName: "NASDAQ",
    },
    currentMarketValueAC: 1938.6,
  },
};

describe("quoteRow", () => {
  it("quoteRow prints the quote date, freshness and stock exchange", () => {
    expect(quoteRow(usdHolding).slice(2, 5)).toEqual(["2026-10-06", "no", "NASDAQ"]);
  });

  it("quoteRow prints the quote provider and ticker symbol", () => {
    expect(quoteRow(usdHolding).slice(5, 8)).toEqual(["tte", "US0378331005__USD@XNAS", "yes"]);
  });

  it("quoteRow prints the exchange rate and account-currency values", () => {
    expect(quoteRow(usdHolding).slice(8)).toEqual(["0.8612", "1520.4", "1938.6"]);
  });

  it("quoteRow falls back to the provider on the quote", () => {
    const fromQuote = {
      ...usdHolding,
      quoteProvider: undefined,
      quoteAndValuation: { quote: { quoteProvider: "ariva" } },
    };
    expect(quoteRow(fromQuote)[5]).toBe("ariva");
  });

  it("quoteRow renders an em dash for every field the API left out", () => {
    expect(quoteRow(manual).slice(2)).toEqual(Array(9).fill("—"));
  });
});

describe("reconciliationRow", () => {
  it("renders the bank lots and price next to ours", () => {
    expect(reconciliationRow(diginex)).toEqual([
      "2000001", "DIGINEX", "2108", "2108", "1.0000", "0.456", "7.602424", "16.6720",
    ]);
  });

  it("renders empty as empty rather than 0 when the bank delivered nothing", () => {
    const row = reconciliationRow(manual);
    expect(row[3]).toBe("—");
    expect(row[4]).toBe("—");
  });

  it("renders a real zero from the bank as 0", () => {
    const row = reconciliationRow({ ...manual, numberOfLotsFromBank: 0 });
    expect(row[3]).toBe("0");
  });
});

describe("detectReconciliationFlags", () => {
  it("flags a collapsed cost basis when lots reconcile but price does not", () => {
    const flags = detectReconciliationFlags(diginex);
    expect(flags).toHaveLength(1);
    expect(flags[0]).toContain("COST BASIS SUSPECT");
  });

  it("raises nothing for a position that reconciles on both", () => {
    expect(detectReconciliationFlags(healthy)).toEqual([]);
  });

  it("flags a holding mismatch when the lot counts disagree", () => {
    const flags = detectReconciliationFlags({ ...healthy, numberOfLotsFromBank: 89 });
    expect(flags[0]).toContain("HOLDING MISMATCH");
  });

  it("reports only the holding mismatch when both ratios deviate", () => {
    const flags = detectReconciliationFlags({ ...diginex, numberOfLotsFromBank: 1054 });
    expect(flags).toHaveLength(1);
    expect(flags[0]).toContain("HOLDING MISMATCH");
  });

  it("raises nothing when the bank delivered no values to compare", () => {
    expect(detectReconciliationFlags(manual)).toEqual([]);
  });

  it("flags a purchase price of 0 against a bank price on a live holding", () => {
    const flags = detectReconciliationFlags({ ...diginex, purchasePrice: 0 });
    expect(flags).toHaveLength(1);
    expect(flags[0]).toContain("COST BASIS SUSPECT");
    expect(flags[0]).toContain("collapsed entirely");
  });

  it("raises nothing for a purchase price of 0 on a closed position", () => {
    const closed = {
      ...diginex,
      numberOfLots: 0,
      numberOfLotsFromBank: 0,
      purchasePrice: 0,
    };
    expect(detectReconciliationFlags(closed)).toEqual([]);
  });
});

const eurBond: InvestmentV2 = {
  id: 1,
  name: "Bond EUR",
  isin: "XS2942479044",
  type: "31_bond",
  currency: "EUR",
  quoteNotation: "PERCENT",
  numberOfLots: 4968.27,
  numberOfLotsFromBank: 4968.27,
  purchasePrice: 0.9807,
  purchasePriceAC: 0.9807,
  purchasePriceFromBank: 98.09,
};

const bankPricedInAcBond: InvestmentV2 = {
  ...eurBond,
  id: 2,
  name: "Bond USD",
  isin: "US68389XCJ28",
  currency: "USD",
  purchasePrice: 1.0892,
  purchasePriceAC: 0.9392,
  purchasePriceFromBank: 93.92,
};

const usdQuotedBond: InvestmentV2 = {
  ...eurBond,
  id: 3,
  name: "Nov 2032",
  isin: "US68389XCJ28",
  currency: "EUR",
  numberOfLots: 5195.4,
  numberOfLotsFromBank: 5195.4,
  purchasePrice: 1.0892,
  purchasePriceAC: 1.0892,
  purchasePriceFromBank: 93.92,
  quoteAndValuation: { quote: { currency: "USD", last: 89.04 } },
  timestamps: { createdAt: "2025-10-31T15:13:27+0000" },
};

const usdToEur = { from: "USD", to: "EUR", date: "2025-10-31", rate: 0.866761 };

describe("priceRatio", () => {
  it("priceRatio scales a PERCENT purchase price to the bank's percent", () => {
    expect(priceRatio(eurBond)).toBe("1.0002");
  });

  it("priceRatio uses the account-currency price when the bank reports in it", () => {
    expect(priceRatio(bankPricedInAcBond)).toBe("1.0000");
  });

  it("priceRatio keeps the raw price for non-PERCENT notation", () => {
    expect(priceRatio(diginex)).toBe("16.6720");
  });

  it("priceRatio renders an em dash when the bank delivered no price", () => {
    expect(priceRatio(manual)).toBe("—");
  });
});

describe("detectReconciliationFlags for PERCENT bonds", () => {
  it("detectReconciliationFlags raises nothing for a EUR bond whose cost basis matches", () => {
    expect(detectReconciliationFlags(eurBond)).toEqual([]);
  });

  it("detectReconciliationFlags raises nothing for a USD bond the bank prices in EUR", () => {
    expect(detectReconciliationFlags(bankPricedInAcBond)).toEqual([]);
  });

  it("detectReconciliationFlags names a currency mismatch when the ratio equals the purchase FX rate", () => {
    const flags = detectReconciliationFlags(usdQuotedBond, usdToEur);
    expect(flags).toHaveLength(1);
    expect(flags[0]).toContain("CURRENCY MISMATCH");
  });

  it("detectReconciliationFlags keeps COST BASIS SUSPECT when no purchase FX rate is known", () => {
    expect(detectReconciliationFlags(usdQuotedBond)[0]).toContain("COST BASIS SUSPECT");
  });

  it("detectReconciliationFlags keeps COST BASIS SUSPECT when the FX rate does not explain the ratio", () => {
    const flags = detectReconciliationFlags(usdQuotedBond, { ...usdToEur, rate: 0.5 });
    expect(flags[0]).toContain("COST BASIS SUSPECT");
  });

  it("detectReconciliationFlags still flags a bond whose cost basis is broken", () => {
    const flags = detectReconciliationFlags({ ...eurBond, purchasePrice: 0.5, purchasePriceAC: 0.5 });
    expect(flags[0]).toContain("COST BASIS SUSPECT");
  });
});
