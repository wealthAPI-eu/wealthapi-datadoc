import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ApiClient } from "../api/client.js";
import type { Fund } from "../api/types.js";

export function registerFundTools(
  server: McpServer,
  client: ApiClient
): void {
  server.registerTool(
    "get_fund_details",
    {
      description:
        "Look up fund metadata by ISIN. Key for detecting bond misclassification — compare the fund database's asset type against the investment's type field. Also useful for merger/ISIN change detection.",
      inputSchema: {
        isin: z.string().describe("ISIN of the fund/security to look up"),
      },
    },
    async ({ isin }) => {
      try {
        const data = await client.getAnonymous<Fund>(`/v1/funds/byIsin/${encodeURIComponent(isin)}`);

        const lines = [
          `Fund details for ${isin}:`,
          "",
          `Name: ${data.name ?? "N/A"}`,
          `ISIN: ${data.isin}`,
          `Currency: ${data.currency ?? "N/A"}`,
          `Type: ${data.type ?? "N/A"}`,
          `Fund Type: ${data.fundType ?? "N/A"}`,
          `Asset Class: ${data.assetClass ?? "N/A"}`,
        ];

        if (data.fundHouseCompany) lines.push(`Fund House: ${data.fundHouseCompany}`);
        if (data.administrator) lines.push(`Administrator: ${data.administrator}`);
        if (data.distributor) lines.push(`Distributor: ${data.distributor}`);
        if (data.custodian) lines.push(`Custodian: ${data.custodian}`);

        const typeStr = (data.type ?? "").toLowerCase();
        const fundTypeStr = (data.fundType ?? "").toLowerCase();
        const assetClassStr = (data.assetClass ?? "").toLowerCase();

        if (
          typeStr.includes("bond") ||
          typeStr.includes("renten") ||
          fundTypeStr.includes("bond") ||
          fundTypeStr.includes("renten") ||
          assetClassStr.includes("bond") ||
          assetClassStr.includes("renten")
        ) {
          lines.push(
            "",
            "ℹ This security appears to be a BOND based on fund database classification. " +
              "Verify that the investment type in the user's portfolio is set to '31_bond'. " +
              "If it's set to '11_stock' or '21_fund', the bondFactor won't be applied and valuations will be off by ~100x."
          );
        }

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
