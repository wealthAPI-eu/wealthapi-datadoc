import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ApiClient } from "../api/client.js";
import type { DividendList } from "../api/types.js";
import { formatCurrency, formatDate, formatTable } from "../util/format.js";

export function registerDividendTools(
  server: McpServer,
  client: ApiClient
): void {
  server.registerTool(
    "get_dividends",
    {
      description:
        "Get dividend payment history for investments. Large dividends can shift the TWROR denominator significantly.",
      inputSchema: {
        accountId: z.array(z.number()).optional().describe("Account ID(s)"),
        investmentId: z.array(z.number()).optional().describe("Investment ID(s)"),
        isin: z.array(z.string()).optional().describe("ISIN(s)"),
        cutoffDate: z.string().optional().describe("Only dividends with payment date after this date (yyyy-MM-dd)"),
        activeInvestmentsOnly: z.boolean().default(true).describe("Only include investments with lots > 0"),
      },
    },
    async ({ accountId, investmentId, isin, cutoffDate, activeInvestmentsOnly }) => {
      try {
        const data = await client.get<DividendList>("/v1/dividends", {
          accountId,
          investmentId,
          isin,
          cutoffDate,
          activeInvestmentsOnly: String(activeInvestmentsOnly),
          excludeImported: "false",
        });
        const dividends = data.dividends ?? [];

        if (dividends.length === 0) {
          return {
            content: [{ type: "text" as const, text: "No dividends found." }],
          };
        }

        const flags: string[] = [];

        const headers = [
          "Investment",
          "ISIN",
          "Payment Date",
          "Gross",
          "Net",
          "Lots",
          "Currency",
        ];
        const rows = dividends.map((d) => {
          const invName = d.investment?.name ?? d.isin ?? "?";
          if (d.grossAmount !== undefined && d.grossAmount > 5000) {
            flags.push(
              `⚠ LARGE DIVIDEND: ${invName} on ${formatDate(d.date ?? "")} — Gross: ${formatCurrency(d.grossAmount, d.currency)}. ` +
                `Large dividends can significantly shift the TWROR denominator.`
            );
          }

          return [
            invName.slice(0, 35),
            d.isin ?? "N/A",
            formatDate(d.date ?? ""),
            d.grossAmount !== undefined
              ? formatCurrency(d.grossAmount, d.currency)
              : "N/A",
            d.netAmount !== undefined
              ? formatCurrency(d.netAmount, d.currency)
              : "N/A",
            d.numberOfLots !== undefined ? String(d.numberOfLots) : "N/A",
            d.currency ?? "N/A",
          ];
        });

        const lines = [
          `Found ${dividends.length} dividend(s):`,
          "",
          formatTable(headers, rows),
        ];

        if (flags.length > 0) {
          lines.push("", "--- ANOMALY FLAGS ---");
          lines.push(...flags);
        }

        return {
          content: [{ type: "text" as const, text: lines.join("\n") }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Error getting dividends: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );
}
