import { describe, it, expect } from "vitest";
import { formatBooking, formatSplitExecution } from "../../src/tools/bookings.js";
import type { Booking, SplitExecution } from "../../src/api/types.js";

const atosBuy: Booking = {
  id: 998877,
  type: "buy",
  valueDate: "2021-01-04T00:00:00Z",
  numberOfLots: 0.0018,
  securityPrice: 45000,
  amount: 81,
  investment: { id: 22285215, name: "ATOS SE", isin: "FR001400X2S4" },
};

const reverseSplit: SplitExecution = {
  id: 5511,
  splitId: 4711,
  splitDate: "2025-04-25T00:00:00Z",
  ratioFrom: 10000,
  ratioTo: 1,
  isReverse: true,
  numberOfLotsBeforeSplit: 18,
  securityPriceBeforeSplit: 4.5,
  entryQuoteBeforeSplit: 4.5,
};

describe("formatSplitExecution", () => {
  it("renders the pre-split lots and price from the API field names", () => {
    const line = formatSplitExecution(reverseSplit, atosBuy);
    expect(line).toContain("before: 18 lots @ 4.5");
  });

  it("takes the post-split values from the booking itself", () => {
    const line = formatSplitExecution(reverseSplit, atosBuy);
    expect(line).toContain("after: 0.0018 lots @ 45000");
  });

  it("renders the ratio and marks a reverse split", () => {
    const line = formatSplitExecution(reverseSplit, atosBuy);
    expect(line).toContain("ratio 10000:1 (reverse)");
  });

  it("renders the split id and date", () => {
    const line = formatSplitExecution(reverseSplit, atosBuy);
    expect(line).toContain("Split #4711 on 2025-04-25");
  });

  it("omits the entry quote when the API does not send one", () => {
    const { entryQuoteBeforeSplit, ...withoutEntryQuote } = reverseSplit;
    expect(formatSplitExecution(withoutEntryQuote, atosBuy)).not.toContain("entry quote");
  });

  it("renders N/A rather than a wrong value when a ratio side is missing", () => {
    expect(formatSplitExecution({ splitId: 1, ratioFrom: 10 }, atosBuy)).toContain("ratio N/A");
  });
});

describe("formatBooking", () => {
  it("emits one split line per split execution", () => {
    const { splitLines } = formatBooking({ ...atosBuy, splits: [reverseSplit] });
    expect(splitLines).toHaveLength(1);
  });

  it("emits no split lines when the booking carries no splits", () => {
    expect(formatBooking(atosBuy).splitLines).toEqual([]);
  });

  it("prints the booking id so a customer can be told which row to remove", () => {
    expect(formatBooking(atosBuy).line).toContain("#998877");
  });

  it("prints both the value date and the bank booking date", () => {
    const { line } = formatBooking({ ...atosBuy, bankBookingDate: "2024-12-18T00:00:00Z" });
    expect(line).toContain("value 2021-01-04");
    expect(line).toContain("bank 2024-12-18");
  });

  it("prints N/A for the bank booking date when the API sends none", () => {
    expect(formatBooking(atosBuy).line).toContain("bank N/A");
  });

  it("prints the exchange rate so a currency effect is not read as an error", () => {
    expect(formatBooking({ ...atosBuy, exchangeRate: 1.0832 }).line).toContain("FX: 1.0832");
  });

  it("prints a zero tax amount rather than suppressing it", () => {
    expect(formatBooking({ ...atosBuy, taxAmount: 0 }).line).toContain("Tax: 0.00 EUR");
  });

  it("prints a zero commission rather than suppressing it", () => {
    expect(formatBooking({ ...atosBuy, commission: 0 }).line).toContain("Commission: 0.00 EUR");
  });

  it("omits tax and commission when the API sends neither", () => {
    const { line } = formatBooking(atosBuy);
    expect(line).not.toContain("Tax:");
    expect(line).not.toContain("Commission:");
  });
});
