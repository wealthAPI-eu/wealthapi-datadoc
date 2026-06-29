import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ApiClient } from "../api/client.js";
import type {
  PortfolioPerformanceResultList,
  TwrorAndCashFlowResult,
  InvestmentPerformance,
  AbsoluteReturnList,
  RealizedGainByYearList,
} from "../api/types.js";
import { formatPercent, formatCurrency, formatDate, formatTable } from "../util/format.js";

export function registerPerformanceTools(
  server: McpServer,
  client: ApiClient
): void {
  server.registerTool(
    "get_portfolio_performance",
    {
      description:
        "Get TWROR (time-weighted rate of return) timeseries for the portfolio over a date range. This is the core tool for identifying performance anomalies — look for days with >2% changes.",
      inputSchema: {
        accountIds: z.array(z.number()).describe("Account/depot ID(s) to calculate performance for"),
        startDate: z.string().describe("Start date (yyyy-MM-dd)"),
        endDate: z.string().optional().describe("End date (yyyy-MM-dd), defaults to today"),
        interval: z
          .enum(["day", "week", "month", "year"])
          .default("day")
          .describe("Interval for data points"),
      },
    },
    async ({ accountIds, startDate, endDate, interval }) => {
      try {
        const body = {
          startDate,
          endDate: endDate ?? new Date().toISOString().slice(0, 10),
          accountIds,
          interval,
          cashFlowAndPerformanceStatisticsParamsList: [{}],
        };

        const data = await client.post<PortfolioPerformanceResultList>(
          "/v2/performance",
          body
        );

        const results = data.portfolioPerformanceResults ?? [];
        if (results.length === 0) {
          return {
            content: [{ type: "text" as const, text: "No performance data returned." }],
          };
        }

        const result = results[0];
        const dataPoints: TwrorAndCashFlowResult[] = result.twrorResults ?? [];

        if (dataPoints.length === 0) {
          return {
            content: [{ type: "text" as const, text: "Performance result contains no data points." }],
          };
        }

        const flags: string[] = [];
        const first = dataPoints[0];
        const last = dataPoints[dataPoints.length - 1];
        const lines: string[] = [
          `Portfolio performance (${interval} interval):`,
          `Period: ${formatDate(first.date)} to ${formatDate(last.date)}`,
          `Data points: ${dataPoints.length}`,
          "",
          `TWROR start: ${formatPercent((first.twror - 1) * 100)}`,
          `TWROR end: ${formatPercent((last.twror - 1) * 100)}`,
          `Market value: ${formatCurrency(first.currentMarketValue ?? 0)} → ${formatCurrency(last.currentMarketValue ?? 0)}`,
          "",
        ];

        let prevTwror: number | null = null;
        for (const dp of dataPoints) {
          if (prevTwror !== null) {
            const dayChange = (dp.twror - prevTwror) * 100;
            if (Math.abs(dayChange) > 2) {
              flags.push(
                `  ⚠ ${formatDate(dp.date)}: TWROR changed by ${dayChange >= 0 ? "+" : ""}${dayChange.toFixed(2)} pp (${formatPercent((prevTwror - 1) * 100)} → ${formatPercent((dp.twror - 1) * 100)})`
              );
            }
          }
          prevTwror = dp.twror;
        }

        if (flags.length > 0) {
          lines.push(
            `--- ANOMALIES: ${flags.length} day(s) with >2 percentage point TWROR change ---`
          );
          lines.push(...flags);
          lines.push("");
        }

        const recent = dataPoints.slice(-20);
        lines.push(
          recent.length < dataPoints.length
            ? "Last 20 data points:"
            : "All data points:"
        );

        for (const dp of recent) {
          const parts = [`  ${formatDate(dp.date)}`];
          parts.push(`TWROR: ${formatPercent((dp.twror - 1) * 100)}`);
          if (dp.currentMarketValue !== undefined) {
            parts.push(`Value: ${formatCurrency(dp.currentMarketValue)}`);
          }
          if (dp.cashFlow !== undefined && dp.cashFlow !== 0) {
            parts.push(`Cash flow: ${formatCurrency(dp.cashFlow)}`);
          }
          lines.push(parts.join(" | "));
        }

        return {
          content: [{ type: "text" as const, text: lines.join("\n") }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Error getting portfolio performance: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  server.registerTool(
    "get_investment_performance",
    {
      description:
        "Get detailed performance (TWROR, ROI, absolute return, trading gains, dividend gains) for a single investment.",
      inputSchema: {
        id: z.number().describe("Investment ID"),
      },
    },
    async ({ id }) => {
      try {
        const data = await client.get<InvestmentPerformance>(
          `/v1/performance/${id}`
        );

        const lines = [
          `Performance for investment ${id}:`,
          "",
        ];

        if (data.holdingTimeInYears !== undefined) {
          lines.push(`Holding time: ${data.holdingTimeInYears.toFixed(2)} years`);
        }

        const formatRecord = (label: string, rec: typeof data.inInvestmentCurrency) => {
          if (!rec) return;
          lines.push("", `${label}:`);
          if (rec.currentMarketValue !== undefined) lines.push(`  Market value: ${formatCurrency(rec.currentMarketValue)}`);
          if (rec.cashFlowSum !== undefined) lines.push(`  Cash flow sum: ${formatCurrency(rec.cashFlowSum)}`);
          if (rec.twror !== undefined) lines.push(`  TWROR: ${formatPercent(rec.twror * 100)}`);
          if (rec.twrorWithDividends !== undefined) lines.push(`  TWROR (with dividends): ${formatPercent(rec.twrorWithDividends * 100)}`);
          if (rec.irr !== undefined) lines.push(`  IRR: ${formatPercent(rec.irr * 100)}`);
          if (rec.irrWithDividends !== undefined) lines.push(`  IRR (with dividends): ${formatPercent(rec.irrWithDividends * 100)}`);
        };

        formatRecord("In investment currency", data.inInvestmentCurrency);
        formatRecord("In account currency (EUR)", data.inAccountCurrency);

        return {
          content: [{ type: "text" as const, text: lines.join("\n") }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Error getting investment performance: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  server.registerTool(
    "get_absolute_return",
    {
      description:
        "Get the absolute return (including dividends) for investments. Complements TWROR by showing actual EUR gains.",
      inputSchema: {
        accountId: z.array(z.number()).optional().describe("Account ID(s)"),
        investmentId: z.array(z.number()).optional().describe("Investment ID(s)"),
        includeDividends: z.boolean().default(true).describe("Include dividends in calculation"),
      },
    },
    async ({ accountId, investmentId, includeDividends }) => {
      try {
        const data = await client.get<AbsoluteReturnList>(
          "/v1/performance/absoluteReturn",
          { accountId, investmentId, includeDividends: String(includeDividends) }
        );
        const returns = data.absoluteReturns ?? [];

        if (returns.length === 0) {
          return {
            content: [{ type: "text" as const, text: "No absolute return data found." }],
          };
        }

        const headers = ["Investment", "ISIN", "Absolute Return", "Return %"];
        const rows = returns.map((r) => {
          const ref = r.investmentReference;
          return [
            ref?.name ?? String(ref?.id ?? "?"),
            ref?.isin ?? "N/A",
            r.absoluteReturn !== undefined ? formatCurrency(r.absoluteReturn) : "N/A",
            r.absoluteReturnInPercent !== undefined
              ? formatPercent(r.absoluteReturnInPercent * 100)
              : "N/A",
          ];
        });

        const lines = [
          `Absolute returns for ${returns.length} investment(s):`,
          `Dividends included: ${includeDividends ? "Yes" : "No"}`,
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
              text: `Error getting absolute return: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  server.registerTool(
    "get_realized_gains",
    {
      description:
        "Get realized gains per year (trading, dividends, interest, other gains — gross and net).",
      inputSchema: {
        accountId: z.array(z.number()).describe("Account ID(s)"),
      },
    },
    async ({ accountId }) => {
      try {
        const data = await client.get<RealizedGainByYearList>(
          "/v1/performance/realizedGains",
          { accountId }
        );
        const years = data.realizedGainsByYear ?? [];

        if (years.length === 0) {
          return {
            content: [{ type: "text" as const, text: "No realized gains data found." }],
          };
        }

        const headers = [
          "Year",
          "Trading (gross)",
          "Trading (net)",
          "Dividends (gross)",
          "Dividends (net)",
          "Interest (gross)",
          "Tax Refunds",
          "Total (net)",
        ];
        const rows = years.map((y) => [
          String(y.year),
          y.grossTradingGain !== undefined ? formatCurrency(y.grossTradingGain) : "N/A",
          y.netTradingGain !== undefined ? formatCurrency(y.netTradingGain) : "N/A",
          y.grossDividendGain !== undefined ? formatCurrency(y.grossDividendGain) : "N/A",
          y.netDividendGain !== undefined ? formatCurrency(y.netDividendGain) : "N/A",
          y.grossInterestGain !== undefined ? formatCurrency(y.grossInterestGain) : "N/A",
          y.taxRefund !== undefined ? formatCurrency(y.taxRefund) : "N/A",
          y.totalNetGain !== undefined ? formatCurrency(y.totalNetGain) : "N/A",
        ]);

        const lines = [
          `Realized gains by year (${years.length} year(s)):`,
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
              text: `Error getting realized gains: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );
}
