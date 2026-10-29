import { describe, it, expect } from "vitest";
import { pageCount, pageOf, pageFooter } from "../../src/util/paginate.js";

const items = Array.from({ length: 23 }, (_, i) => i + 1);

describe("pageCount", () => {
  it("pageCount rounds a partial last page up", () => {
    expect(pageCount(23, 10)).toBe(3);
  });

  it("pageCount returns one page for an empty series", () => {
    expect(pageCount(0, 10)).toBe(1);
  });
});

describe("pageOf", () => {
  it("pageOf returns the whole series when it fits in one page", () => {
    expect(pageOf(items, 1, 500)).toHaveLength(23);
  });

  it("pageOf returns the rows of the requested page", () => {
    expect(pageOf(items, 3, 10)).toEqual([21, 22, 23]);
  });

  it("pageOf returns nothing past the last page", () => {
    expect(pageOf(items, 4, 10)).toEqual([]);
  });
});

describe("pageFooter", () => {
  it("pageFooter points to the next page when more rows exist", () => {
    expect(pageFooter(23, 1, 10)).toBe(
      "Rows 1-10 of 23 (page 1 of 3). Call again with page=2 for the next rows."
    );
  });

  it("pageFooter states the range only on the last page", () => {
    expect(pageFooter(23, 3, 10)).toBe("Rows 21-23 of 23 (page 3 of 3).");
  });
});
