import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ApiClient } from "../api/client.js";
import type { InvestmentV2, PageableInvestmentV2List, PageableInvestmentList } from "../api/types.js";
import { formatCurrency, formatDate, formatPercent, formatTable } from "../util/format.js";
import { fetchPurchaseFx, fxExplainsRatio, fxMismatchFlag, type PurchaseFx } from "./bond-fx.js";

const HOLDING_HEADERS = [
  "ID", "Name", "ISIN", "Type", "Notation", "Lots", "Quote",
  "Market Value", "Purchase Value", "P&L %", "Currency",
];

const RECONCILIATION_HEADERS = [
  "ID", "Name", "Lots", "Lots (bank)", "Lots ratio",
  "Purch. Price", "Price (bank)", "Price ratio",
];

const QUOTE_HEADERS = [
  "ID", "Name", "Quote date", "Today", "Exchange", "Provider", "Ticker",
  "Valid ticker", "FX rate", "Purchase Value (AC)", "Market Value (AC)",
];

const EMPTY = "—";

function emptyOrValue(value?: number): string {
  return value === undefined || value === null ? EMPTY : String(value);
}

function yesNo(value?: boolean): string {
  if (value === undefined || value === null) return EMPTY;
  return value ? "yes" : "no";
}

function bankRatio(ours?: number, fromBank?: number): string {
  if (ours === undefined || ours === null) return EMPTY;
  if (fromBank === undefined || fromBank === null) return EMPTY;
  if (ours === 0) return EMPTY;
  return (fromBank / ours).toFixed(4);
}

function bankUnitScale(inv: InvestmentV2): number {
  return inv.quoteNotation === "PERCENT" ? 100 : 1;
}

function inBankUnit(price: number | undefined, scale: number): number | undefined {
  return price === undefined || price === null ? undefined : price * scale;
}

function closestToOne(ratios: string[]): string {
  return ratios.reduce((best, r) =>
    Math.abs(Number(r) - 1) < Math.abs(Number(best) - 1) ? r : best
  );
}

export function priceRatio(inv: InvestmentV2): string {
  const scale = bankUnitScale(inv);
  const ratios = [inv.purchasePrice, inv.purchasePriceAC]
    .map((price) => bankRatio(inBankUnit(price, scale), inv.purchasePriceFromBank))
    .filter((ratio) => ratio !== EMPTY);
  return ratios.length === 0 ? EMPTY : closestToOne(ratios);
}

function isDeviating(ratio: string, tolerance: number): boolean {
  if (ratio === EMPTY) return false;
  return Math.abs(Number(ratio) - 1) > tolerance;
}

function hasCollapsedCostBasis(inv: InvestmentV2): boolean {
  if (!inv.numberOfLots || inv.numberOfLots <= 0) return false;
  if (inv.purchasePrice !== 0) return false;
  return Boolean(inv.purchasePriceFromBank);
}

export function holdingRow(inv: InvestmentV2): string[] {
  const qv = inv.quoteAndValuation;
  return [
    String(inv.id),
    (inv.name ?? "N/A").slice(0, 40),
    inv.isin ?? "N/A",
    inv.type ?? "N/A",
    inv.quoteNotation ?? EMPTY,
    emptyOrValue(inv.numberOfLots),
    emptyOrValue(qv?.quote?.last),
    qv?.currentMarketValue !== undefined
      ? formatCurrency(qv.currentMarketValue, inv.currency)
      : EMPTY,
    inv.purchaseValue !== undefined
      ? formatCurrency(inv.purchaseValue, inv.currency)
      : EMPTY,
    qv?.returnOnInvestmentInPercent !== undefined
      ? formatPercent(qv.returnOnInvestmentInPercent * 100)
      : EMPTY,
    inv.currency ?? "N/A",
  ];
}

export function quoteRow(inv: InvestmentV2): string[] {
  const quote = inv.quoteAndValuation?.quote;
  return [
    String(inv.id),
    (inv.name ?? "N/A").slice(0, 40),
    quote?.lastDateTime ? formatDate(quote.lastDateTime) : EMPTY,
    yesNo(quote?.isToday),
    quote?.stockExchangeName ?? EMPTY,
    inv.quoteProvider ?? quote?.quoteProvider ?? EMPTY,
    inv.tickerSymbol ?? EMPTY,
    yesNo(inv.hasValidTickerSymbol),
    emptyOrValue(inv.exchangeRate),
    emptyOrValue(inv.purchaseValueAC),
    emptyOrValue(inv.quoteAndValuation?.currentMarketValueAC),
  ];
}

export function reconciliationRow(inv: InvestmentV2): string[] {
  return [
    String(inv.id),
    (inv.name ?? "N/A").slice(0, 40),
    emptyOrValue(inv.numberOfLots),
    emptyOrValue(inv.numberOfLotsFromBank),
    bankRatio(inv.numberOfLots, inv.numberOfLotsFromBank),
    emptyOrValue(inv.purchasePrice),
    emptyOrValue(inv.purchasePriceFromBank),
    priceRatio(inv),
  ];
}

export function detectReconciliationFlags(inv: InvestmentV2, fx?: PurchaseFx): string[] {
  const lotsRatio = bankRatio(inv.numberOfLots, inv.numberOfLotsFromBank);
  const ratio = priceRatio(inv);
  const label = `"${inv.name ?? inv.id}" (${inv.isin ?? "no ISIN"})`;
  const flags: string[] = [];

  if (isDeviating(lotsRatio, 0.001)) {
    flags.push(
      `⚠ HOLDING MISMATCH: ${label} holds ${inv.numberOfLots} lots but the bank reports ${inv.numberOfLotsFromBank} (ratio ${lotsRatio}). The booking history does not reconcile with the bank position.`
    );
  }

  if (!isDeviating(lotsRatio, 0.001) && isDeviating(ratio, 0.05) && fx && fxExplainsRatio(ratio, fx)) {
    flags.push(fxMismatchFlag(label, ratio, fx));
  } else if (!isDeviating(lotsRatio, 0.001) && isDeviating(ratio, 0.05)) {
    flags.push(
      `⚠ COST BASIS SUSPECT: ${label} reconciles on lots but the purchase price is ${inv.purchasePrice} against the bank's ${inv.purchasePriceFromBank} (ratio ${ratio}). The holding is intact; the cost basis is not.`
    );
  }

  if (!isDeviating(lotsRatio, 0.001) && hasCollapsedCostBasis(inv)) {
    flags.push(
      `⚠ COST BASIS SUSPECT: ${label} still holds ${inv.numberOfLots} lots but its purchase price is 0 against the bank's ${inv.purchasePriceFromBank}. The cost basis has collapsed entirely, so no ratio can be shown.`
    );
  }

  return flags;
}

export function registerInvestmentTools(
  server: McpServer,
  client: ApiClient
): void {
  server.registerTool(
    "get_investments",
    {
      description:
        "List all investments (holdings) for the user. Shows name, ISIN, type, quote notation, lots, quote, market value, purchase value and gain/loss, a quote source and FX table (quote date, whether it is from today, stock exchange, quote provider, ticker symbol, exchange rate, account-currency values), plus a bank reconciliation table comparing our lots and purchase price against the values the bank delivered. Use 'Notation' (not the type field) to decide whether a quote is a percentage of nominal. A lots ratio of 1 with a deviating price ratio means the holding reconciles but the cost basis is broken.",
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
        const purchaseFx = await Promise.all(investments.map((inv) => fetchPurchaseFx(client, inv)));

        for (const [index, inv] of investments.entries()) {
          const quote = inv.quoteAndValuation?.quote?.last;
          const plPercent = inv.quoteAndValuation?.returnOnInvestmentInPercent;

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

          flags.push(...detectReconciliationFlags(inv, purchaseFx[index]));
        }

        const lines = [
          `Found ${investments.length} investment(s):`,
          "",
          formatTable(HOLDING_HEADERS, investments.map(holdingRow)),
          "",
          "--- BANK RECONCILIATION ---",
          `Ratios are bank value / our value. The price ratio puts our price in the bank's unit (x100 for PERCENT notation) and uses the closer of the investment-currency and account-currency price. ${EMPTY} means the bank delivered no value, which is normal for manual depots and is not a fault.`,
          "",
          formatTable(RECONCILIATION_HEADERS, investments.map(reconciliationRow)),
          "",
          "--- QUOTE SOURCE AND FX ---",
          "Quote date and Today show how fresh the quote is. AC values are in the account currency; FX rate converts the investment currency into it.",
          "",
          formatTable(QUOTE_HEADERS, investments.map(quoteRow)),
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
