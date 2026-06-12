import { describe, it, expect } from "vitest";
import { formatCurrency, formatPercent, formatDate, formatTable } from "../../src/util/format.js";

describe("formatCurrency", () => {
  it("formats positive EUR amounts with two decimals", () => {
    expect(formatCurrency(1234.5)).toBe("1,234.50 EUR");
  });

  it("formats negative amounts", () => {
    expect(formatCurrency(-42.1, "USD")).toBe("-42.10 USD");
  });

  it("formats zero", () => {
    expect(formatCurrency(0)).toBe("0.00 EUR");
  });

  it("uses provided currency", () => {
    expect(formatCurrency(100, "CHF")).toBe("100.00 CHF");
  });

  it("rounds to two decimal places", () => {
    expect(formatCurrency(1.999)).toBe("2.00 EUR");
  });
});

describe("formatPercent", () => {
  it("adds + sign for positive values", () => {
    expect(formatPercent(12.34)).toBe("+12.34%");
  });

  it("keeps - sign for negative values", () => {
    expect(formatPercent(-5.1)).toBe("-5.10%");
  });

  it("treats zero as non-negative", () => {
    expect(formatPercent(0)).toBe("+0.00%");
  });

  it("handles large TWROR values (e.g. 581.6%)", () => {
    expect(formatPercent(581.6)).toBe("+581.60%");
  });
});

describe("formatDate", () => {
  it("extracts date portion from ISO datetime string", () => {
    expect(formatDate("2024-01-15T10:30:00Z")).toBe("2024-01-15");
  });

  it("handles date-only strings", () => {
    expect(formatDate("2024-06-01")).toBe("2024-06-01");
  });

  it("returns N/A for empty string", () => {
    expect(formatDate("")).toBe("N/A");
  });
});

describe("formatTable", () => {
  it("formats headers and rows with aligned columns", () => {
    const result = formatTable(["Name", "Value"], [["A", "100"], ["BB", "2"]]);
    const lines = result.split("\n");
    expect(lines).toHaveLength(4); // header + separator + 2 rows
    expect(lines[0]).toContain("Name");
    expect(lines[0]).toContain("Value");
    expect(lines[1]).toMatch(/^-+\s\|\s-+$/);
  });

  it("pads columns to the widest value", () => {
    const result = formatTable(["X"], [["short"], ["a much longer value"]]);
    const lines = result.split("\n");
    // All lines should have the same length
    const lengths = lines.map((l) => l.length);
    expect(new Set(lengths).size).toBe(1);
  });

  it("handles empty rows", () => {
    const result = formatTable(["A", "B"], []);
    const lines = result.split("\n");
    expect(lines).toHaveLength(2); // header + separator only
  });
});
