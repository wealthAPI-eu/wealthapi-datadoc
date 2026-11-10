import { describe, it, expect } from "vitest";
import { connectionLabel, syncRow } from "../../src/tools/accounts.js";
import type { Account } from "../../src/api/types.js";

const linkedDepot: Account = {
  id: 3392307,
  name: "Depot",
  type: "01_depot",
  bankName: "Trade Republic",
  bankConnectionType: "WEALTH_API",
  bankConnectionStatus: { status: "ACTIVE" },
  hasSynchronizationIssues: false,
  lastSyncDate: "2026-11-04T06:12:00Z",
  lastAutoSyncDate: "2026-11-04T06:12:00Z",
  lastManualSyncDate: "2026-10-30T18:01:00Z",
  initialBalanceDate: "2023-02-01T00:00:00Z",
};

const manualDepot: Account = { id: 4157414, name: "Manual", type: "01_depot" };

describe("connectionLabel", () => {
  it("connectionLabel returns the bank connection type for a linked account", () => {
    expect(connectionLabel(linkedDepot)).toBe("WEALTH_API");
  });

  it("connectionLabel returns manual when the account has no bank connection", () => {
    expect(connectionLabel(manualDepot)).toBe("manual");
  });
});

describe("syncRow", () => {
  it("syncRow prints bank name, connection and status", () => {
    expect(syncRow(linkedDepot).slice(1, 4)).toEqual(["Trade Republic", "WEALTH_API", "ACTIVE"]);
  });

  it("syncRow prints the sync issues flag", () => {
    expect(syncRow(linkedDepot)[4]).toBe("no");
  });

  it("syncRow prints the last sync dates", () => {
    expect(syncRow(linkedDepot).slice(5, 8)).toEqual(["2026-11-04", "2026-11-04", "2026-10-30"]);
  });

  it("syncRow prints the date where the history starts", () => {
    expect(syncRow(linkedDepot)[8]).toBe("2023-02-01");
  });

  it("syncRow prints dashes for a manual account", () => {
    expect(syncRow(manualDepot)).toEqual(["4157414", "—", "manual", "—", "—", "—", "—", "—", "—"]);
  });
});
