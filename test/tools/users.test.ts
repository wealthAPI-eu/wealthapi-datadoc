import { describe, it, expect } from "vitest";
import { formatProfile, formatCustomProperty } from "../../src/tools/users.js";

describe("formatProfile", () => {
  it("labels the reporting currency, which changes every displayed figure", () => {
    expect(formatProfile({ reportingCurrency: "CHF" })).toEqual([
      "  Reporting currency: CHF",
    ]);
  });

  it("omits fields the API did not return", () => {
    expect(formatProfile({ reportingCurrency: "EUR" })).toHaveLength(1);
  });

  it("keeps a false flag rather than dropping it", () => {
    expect(formatProfile({ isTrackingEnabled: false })).toEqual([
      "  Tracking enabled: false",
    ]);
  });

  it("says so when the profile carries no settings", () => {
    expect(formatProfile({})).toEqual(["  No profile settings returned."]);
  });
});

describe("formatCustomProperty", () => {
  it("renders the key and its JSON value", () => {
    expect(formatCustomProperty({ key: "budgetMonthStartsOn", value: { day: 15 } })).toBe(
      '  budgetMonthStartsOn: {"day":15}'
    );
  });

  it("renders null for a property with no value", () => {
    expect(formatCustomProperty({ key: "someFlag" })).toBe("  someFlag: null");
  });
});
