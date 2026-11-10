import { describe, it, expect } from "vitest";
import { BOOKING_TYPE_FILTERS, formatBooking, historyStartLine, transactionRow, formatSplitExecution } from "../../src/tools/bookings.js";
import type { Booking, SplitExecution, Transaction } from "../../src/api/types.js";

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

  it("formatBooking prints the data source", () => {
    expect(formatBooking({ ...atosBuy, dataSource: "BANKING_API" }).line).toContain("Source: BANKING_API");
  });

  it("formatBooking prints a dash when the backend stored no data source", () => {
    expect(formatBooking(atosBuy).line).toContain("Source: —");
  });

  it("formatBooking prints the external id", () => {
    expect(formatBooking({ ...atosBuy, externalId: "BANK-4711" }).line).toContain("Ext ID: BANK-4711");
  });

  it("formatBooking prints a dash when there is no external id", () => {
    expect(formatBooking(atosBuy).line).toContain("Ext ID: —");
  });

  it("formatBooking prints the user's comment", () => {
    expect(formatBooking({ ...atosBuy, comment: "Sparplan" }).line).toContain('Comment: "Sparplan"');
  });

  it("formatBooking omits the comment when there is none", () => {
    expect(formatBooking(atosBuy).line).not.toContain("Comment:");
  });
});

describe("BOOKING_TYPE_FILTERS", () => {
  it("BOOKING_TYPE_FILTERS does not offer switch, which the backend rejects", () => {
    expect(BOOKING_TYPE_FILTERS).not.toContain("switch");
  });

  it("BOOKING_TYPE_FILTERS offers book_in and book_out to find a switch", () => {
    expect(BOOKING_TYPE_FILTERS).toEqual(expect.arrayContaining(["book_in", "book_out"]));
  });
});

describe("transactionRow", () => {
  const deposit: Transaction = {
    id: 7,
    type: "deposit",
    amount: 100,
    currency: "EUR",
    valueDate: "2025-01-02T00:00:00Z",
    dataSource: "BANKING_API",
  };

  it("transactionRow prints the data source", () => {
    expect(transactionRow(deposit)).toContain("BANKING_API");
  });

  it("transactionRow prints a dash when there is no data source", () => {
    expect(transactionRow({ ...deposit, dataSource: undefined })[6]).toBe("—");
  });
});

describe("historyStartLine", () => {
  it("historyStartLine prints the start of the transaction history", () => {
    expect(historyStartLine("2025-01-02")).toBe("Start of transaction history: 2025-01-02");
  });

  it("historyStartLine says when the API reports no start", () => {
    expect(historyStartLine(undefined)).toBe("Start of transaction history: not reported");
  });
});
