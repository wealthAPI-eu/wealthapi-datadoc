import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ApiClient } from "../api/client.js";
import type { PageableInvestmentV2List, PageableInvestmentList } from "../api/types.js";
import { formatCurrency, formatPercent, formatTable } from "../util/format.js";

export function registerInvestmentTools(
  server: McpServer,
  client: ApiClient
): void {
  server.registerTool(
    "get_investments",
    {
      description:
        "List all investments (holdings) for the user. Shows name, ISIN, type, number of lots, market value, and gain/loss. Pay attention to the 'type' field — especially '31_bond' which affects how quotes are interpreted.",
      inputSchema: {
        depotId: z.array(z.number()).optional().describe("Filter by depot ID(s)"),
        includeHistoric: z.boolean().default(false).describe("Include sold (historic) positions"),
      },
    },
    async ({ depotId, includeHistoric }) => {
      try {
        const data = await client.get<PageableInvestmentV2List>("/v2/investments", {
          depotId,
          includeHistoric: String(includeHistoric),
          include: "quoteAndValuation",
          perPage: 500,
        });
        const investments = data.investments ?? [];

        if (investments.length === 0) {
          return {
            content: [
              {
                type: "text" as const,
                text: "No investments found for this user.",
              },
            ],
          };
        }

        const flags: string[] = [];

        const headers = ["ID", "Name", "ISIN", "Type", "Lots", "Quote", "Market Value", "P&L %", "Currency"];
        const rows = investments.map((inv) => {
          const qv = inv.quoteAndValuation;
          const quote = qv?.quote?.last;
          const marketValue = qv?.currentMarketValue;
          const plPercent = qv?.returnOnInvestmentInPercent;

          if (inv.type === "31_bond" && quote !== undefined && quote > 1000) {
            flags.push(
              `⚠ POSSIBLE MISCLASSIFICATION: "${inv.name}" (${inv.isin}) is typed as 31_bond but has quote ${quote} (bonds typically quote 0-130 as percentage of face value). This may be a stock/fund incorrectly classified as a bond.`
            );
          }

          if (plPercent !== undefined && Math.abs(plPercent) > 1) {
            flags.push(
              `⚠ EXTREME P&L: "${inv.name}" (${inv.isin}) has ${formatPercent(plPercent * 100)} gain/loss — investigate for data issues.`
            );
          }

          return [
            String(inv.id),
            (inv.name ?? "N/A").slice(0, 40),
            inv.isin ?? "N/A",
            inv.type ?? "N/A",
            inv.numberOfLots !== undefined ? String(inv.numberOfLots) : "N/A",
            quote !== undefined ? String(quote) : "N/A",
            marketValue !== undefined
              ? formatCurrency(marketValue, inv.currency)
              : "N/A",
            plPercent !== undefined
              ? formatPercent(plPercent * 100)
              : "N/A",
            inv.currency ?? "N/A",
          ];
        });

        const lines = [
          `Found ${investments.length} investment(s):`,
          "",
          formatTable(headers, rows),
        ];

        if (flags.length > 0) {
          lines.push("", "--- ANOMALY FLAGS ---");
          lines.push(...flags);
        }

        if (data.paging && data.paging.pageCount > 1) {
          lines.push(
            "",
            `Note: Showing page 1 of ${data.paging.pageCount} (${data.paging.totalCount} total investments)`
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
              text: `Error listing investments: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  server.registerTool(
    "get_gainers_and_losers",
    {
      description:
        "Get the top gainers or losers by today's change or total change. Useful for quickly identifying outlier investments.",
      inputSchema: {
        mode: z
          .enum(["gainers", "losers", "gainersTotal", "losersTotal"])
          .describe(
            "Mode: 'gainers'/'losers' for today's change, 'gainersTotal'/'losersTotal' for total change"
          ),
        max: z.number().default(5).describe("Maximum number of results (default: 5)"),
        accountId: z
          .array(z.number())
          .optional()
          .describe("Filter by account ID(s); uses all accounts if not provided"),
      },
    },
    async ({ mode, max, accountId }) => {
      try {
        const data = await client.get<PageableInvestmentList>(
          "/v1/investments/gainersAndLosers",
          { mode, max, accountId }
        );
        const investments = data.investments ?? [];

        if (investments.length === 0) {
          return {
            content: [
              { type: "text" as const, text: `No ${mode} found.` },
            ],
          };
        }

        const isTotal = mode.includes("Total");
        const headers = [
          "Name",
          "ISIN",
          "Type",
          isTotal ? "Total Change %" : "Today's Change %",
          "Quote",
          "Market Value",
        ];
        const rows = investments.map((inv) => [
          (inv.name ?? "N/A").slice(0, 40),
          inv.isin ?? "N/A",
          inv.type ?? "N/A",
          isTotal
            ? inv.returnOnInvestmentInPercent !== undefined
              ? formatPercent(inv.returnOnInvestmentInPercent * 100)
              : "N/A"
            : inv.quote?.changePercentAbs !== undefined
              ? formatPercent(inv.quote.changePercentAbs * 100)
              : "N/A",
          inv.quote?.last !== undefined ? String(inv.quote.last) : "N/A",
          inv.currentMarketValue !== undefined
            ? formatCurrency(inv.currentMarketValue, inv.currency)
            : "N/A",
        ]);

        const lines = [
          `Top ${investments.length} ${mode}:`,
          "",
          formatTable(headers, rows),
        ];

        return {
          content: [{ type: "text" as const, text: lines.join("\n") }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Error getting gainers/losers: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );
}
