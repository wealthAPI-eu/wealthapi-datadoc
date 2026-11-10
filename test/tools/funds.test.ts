import { describe, it, expect } from "vitest";
import { fundLines, isBondFund } from "../../src/tools/funds.js";
import type { Fund } from "../../src/api/types.js";

const iShares: Fund = {
  isin: "IE00B4L5Y983",
  name: "iShares Core MSCI World UCITS ETF",
  type: "22_etf",
  category: "Aktienfonds",
  subCategory: "Aktienfonds Welt",
  fundCurrency: "USD",
};

const bondFund: Fund = {
  isin: "LU0414505502",
  name: "Some Bond Fund",
  type: "21_fund",
  category: "Rentenfonds",
  fundCurrency: "EUR",
};

describe("fundLines", () => {
  it("fundLines reads the currency from fundCurrency", () => {
    expect(fundLines(iShares)).toContain("Currency: USD");
  });

  it("fundLines prints the fund type from type", () => {
    expect(fundLines(iShares)).toContain("Fund type: 22_etf");
  });

  it("fundLines prints category and sub-category", () => {
    const lines = fundLines(iShares);
    expect(lines).toContain("Category: Aktienfonds");
    expect(lines).toContain("Sub-category: Aktienfonds Welt");
  });

  it("fundLines prints N/A when the database sends no value", () => {
    expect(fundLines({ isin: "XX0000000000" })).toContain("Currency: N/A");
  });

  it("fundLines warns that a fund must never be typed as a bond", () => {
    expect(fundLines(iShares).join("\n")).toContain("'31_bond'");
  });

  it("fundLines adds the bond-fund note only for bond funds", () => {
    expect(fundLines(bondFund).join("\n")).toContain("This is a bond fund");
    expect(fundLines(iShares).join("\n")).not.toContain("This is a bond fund");
  });
});

describe("isBondFund", () => {
  it("isBondFund detects a German Rentenfonds category", () => {
    expect(isBondFund(bondFund)).toBe(true);
  });

  it("isBondFund detects an English bond sub-category", () => {
    expect(isBondFund({ isin: "X", subCategory: "Bond EUR" })).toBe(true);
  });

  it("isBondFund is false for an equity fund", () => {
    expect(isBondFund(iShares)).toBe(false);
  });
});
