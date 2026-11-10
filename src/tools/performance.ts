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
import { DEFAULT_PAGE_SIZE, pageFooter, pageOf } from "../util/paginate.js";

const ASSET_CLASSES = [
  "11_stock", "21_fund", "22_etf", "31_bond", "41_cash", "51_certos", "52_future",
  "61_pmetals", "71_massets", "81_fcurr", "82_crypto", "91_managed",
] as const;

const PERFORMANCE_HEADERS = [
  "Date", "TWROR", "Market Value", "Purchase Value", "Cash Flow", "Cash Flow Sum", "Cash Balance",
];

function currencyOrEmpty(value?: number): string {
  return value === undefined || value === null ? "—" : formatCurrency(value);
}

export function performanceRow(dp: TwrorAndCashFlowResult): string[] {
  return [
    formatDate(dp.date),
    formatPercent((dp.twror - 1) * 100),
    currencyOrEmpty(dp.currentMarketValue),
    currencyOrEmpty(dp.purchaseValue),
    currencyOrEmpty(dp.cashFlow),
    currencyOrEmpty(dp.cashFlowSum),
    currencyOrEmpty(dp.cashBalance),
  ];
}

export interface PerformanceRequest {
  accountIds: number[];
  startDate: string;
  endDate?: string;
  interval: string;
  intervalPosition?: string;
  includeCash: boolean;
  includeDividends: boolean;
  assetClasses?: string[];
}

export function performanceBody(request: PerformanceRequest, today: string) {
  return {
    startDate: request.startDate,
    endDate: request.endDate ?? today,
    accountIds: request.accountIds,
    interval: request.interval,
    intervalPosition: request.intervalPosition,
    cashFlowAndPerformanceStatisticsParamsList: [
      {
        includeCash: request.includeCash,
        includeDividends: request.includeDividends,
        assetClasses: request.assetClasses ?? [],
      },
    ],
  };
}

export function emptyPerformanceMessage(request: Pick<PerformanceRequest, "includeCash" | "assetClasses">): string {
  if (request.includeCash && request.assetClasses?.length) {
    return "No performance data returned. The backend returns nothing when includeCash is combined with assetClasses: an asset-class filter calculates quote performance only. Drop one of the two.";
  }
  return "No performance data returned.";
}

export function registerPerformanceTools(
  server: McpServer,
  client: ApiClient
): void {
  server.registerTool(
    "get_portfolio_performance",
    {
      description:
        "Get TWROR (time-weighted rate of return) timeseries for the portfolio over a date range. This is the core tool for identifying performance anomalies — look for days with >2% changes. Every data point shows market value, purchase value, cash flow, accumulated cash flow and cash balance. Long series are paginated; the footer says which page to request next.",
      inputSchema: {
        accountIds: z.array(z.number()).describe("Account/depot ID(s) to calculate performance for"),
        startDate: z.string().describe("Start date (yyyy-MM-dd)"),
        endDate: z.string().optional().describe("End date (yyyy-MM-dd), defaults to today"),
        interval: z
          .enum(["day", "week", "month", "year"])
          .default("day")
          .describe("Interval for data points"),
        intervalPosition: z
          .enum(["current", "first", "last"])
          .optional()
          .describe("Which day of each week/month/year is used; ignored for interval 'day'. Backend default: current"),
        includeCash: z.boolean().default(false).describe("Include the reference accounts' cash balance (also includes dividends)"),
        includeDividends: z.boolean().default(true).describe("Include dividends in the performance"),
        assetClasses: z
          .array(z.enum(ASSET_CLASSES))
          .optional()
          .describe("Only include these asset classes; with a filter only quote performance is calculated (no cash, no dividends). Do not combine with includeCash: the backend then returns no data"),
        page: z.number().int().min(1).default(1).describe("Page of data points to show"),
        pageSize: z.number().int().min(1).default(DEFAULT_PAGE_SIZE).describe("Data points per page"),
      },
    },
    async ({ accountIds, startDate, endDate, interval, intervalPosition, includeCash, includeDividends, assetClasses, page, pageSize }) => {
      try {
        const body = performanceBody(
          { accountIds, startDate, endDate, interval, intervalPosition, includeCash, includeDividends, assetClasses },
          new Date().toISOString().slice(0, 10)
        );

        const data = await client.post<PortfolioPerformanceResultList>(
          "/v2/performance",
          body
        );

        const results = data.portfolioPerformanceResults ?? [];
        if (results.length === 0) {
          return {
            content: [{ type: "text" as const, text: emptyPerformanceMessage({ includeCash, assetClasses }) }],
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
          `Cash included: ${includeCash ? "Yes" : "No"} | Dividends included: ${includeDividends ? "Yes" : "No"}${assetClasses?.length ? ` | Asset classes: ${assetClasses.join(", ")}` : ""}`,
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

        lines.push(
          formatTable(PERFORMANCE_HEADERS, pageOf(dataPoints, page, pageSize).map(performanceRow)),
          "",
          pageFooter(dataPoints.length, page, pageSize),
        );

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
