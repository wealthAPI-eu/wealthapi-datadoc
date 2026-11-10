import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ApiClient } from "../api/client.js";
import type { Fund } from "../api/types.js";

const NA = "N/A";

const TYPE_HINT =
  "The fund database only holds funds and ETFs. The user's investment for this ISIN should be typed '21_fund' or '22_etf' with a NOMINAL quote notation. " +
  "A fund is quoted per unit, never as a percentage of nominal, so '31_bond' or a percentage notation is a misclassification.";

const BOND_FUND_HINT =
  "This is a bond fund. It is still quoted per unit: do not expect a percentage quote or a bondFactor.";

export function isBondFund(fund: Fund): boolean {
  const text = `${fund.category ?? ""} ${fund.subCategory ?? ""}`.toLowerCase();
  return text.includes("renten") || text.includes("bond");
}

export function fundLines(fund: Fund): string[] {
  const lines = [
    `Name: ${fund.name ?? NA}`,
    `ISIN: ${fund.isin}`,
    `WKN: ${fund.wkn ?? NA}`,
    `Currency: ${fund.fundCurrency ?? NA}`,
    `Fund type: ${fund.type ?? NA}`,
    `Category: ${fund.category ?? NA}`,
    `Sub-category: ${fund.subCategory ?? NA}`,
    `Emitter: ${fund.emitter ?? NA}`,
    `SRRI risk level: ${fund.riskLevelSrri ?? NA}`,
    `Last updated: ${fund.lastUpdatedAt ?? NA}`,
    "",
    TYPE_HINT,
  ];
  if (isBondFund(fund)) lines.push(BOND_FUND_HINT);
  return lines;
}

export function registerFundTools(
  server: McpServer,
  client: ApiClient
): void {
  server.registerTool(
    "get_fund_details",
    {
      description:
        "Look up a fund or ETF in the fund database by ISIN: currency, fund type (fund/etf), category and sub-category. The database holds only funds and ETFs, so a hit means the investment must be typed fund/ETF with a NOMINAL quote notation; a miss proves nothing about bonds or stocks. Also useful for merger/ISIN change detection.",
      inputSchema: {
        isin: z.string().describe("ISIN of the fund/security to look up"),
      },
    },
    async ({ isin }) => {
      try {
        const data = await client.getAnonymous<Fund>(`/v1/funds/byIsin/${encodeURIComponent(isin)}`);
        const lines = [`Fund details for ${isin}:`, "", ...fundLines(data)];
        return {
          content: [{ type: "text" as const, text: lines.join("\n") }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Error getting fund details for ${isin}: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );
}
