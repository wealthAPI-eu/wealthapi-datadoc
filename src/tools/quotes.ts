import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ApiClient } from "../api/client.js";
import type { HistoricQuoteEntry, HistoricQuoteList, QuoteList, ExchangeRate } from "../api/types.js";
import { resolveTickers } from "../api/ticker-lookup.js";
import type { SkippedInvestment, TickerResolution } from "../api/ticker-lookup.js";
import { formatDate, formatCurrency } from "../util/format.js";

function detectQuoteAnomalies(
  quotes: HistoricQuoteEntry[],
  interval?: string,
): string[] {
  const flags: string[] = [];
  let prevQuote: { date: string; value: number } | null = null;
  let staleCount = 0;

  for (const q of quotes) {
    if (prevQuote) {
      const prevDate = new Date(prevQuote.date);
      const currDate = new Date(q.date);
      const dayDiff = Math.round(
        (currDate.getTime() - prevDate.getTime()) / (1000 * 60 * 60 * 24)
      );

      if (dayDiff > 4 && (!interval || interval === "day")) {
        flags.push(
          `  ⚠ GAP: ${dayDiff} calendar days between ${formatDate(prevQuote.date)} and ${formatDate(q.date)}`
        );
      }

      if (prevQuote.value !== 0) {
        const changePct =
          ((q.value - prevQuote.value) / Math.abs(prevQuote.value)) * 100;
        if (Math.abs(changePct) > 10) {
          flags.push(
            `  ⚠ JUMP: ${formatDate(prevQuote.date)} → ${formatDate(q.date)}: ${prevQuote.value} → ${q.value} (${changePct >= 0 ? "+" : ""}${changePct.toFixed(1)}%)`
          );
        }
      }

      if (q.value === prevQuote.value) {
        staleCount++;
      } else {
        if (staleCount >= 5) {
          flags.push(
            `  ⚠ STALE: Price ${prevQuote.value} repeated for ${staleCount + 1} consecutive days ending ${formatDate(prevQuote.date)}`
          );
        }
        staleCount = 0;
      }
    }
    prevQuote = q;
  }

  if (staleCount >= 5 && prevQuote) {
    flags.push(
      `  ⚠ STALE: Price ${prevQuote.value} repeated for ${staleCount + 1} consecutive days ending ${formatDate(prevQuote.date)}`
    );
  }

  return flags;
}

async function resolveQuoteTargets(
  client: ApiClient,
  investmentId?: number[],
  accountId?: number[],
  tickerSymbol?: string[],
): Promise<TickerResolution> {
  if (!investmentId?.length && !accountId?.length) {
    return { tickers: tickerSymbol ?? [], names: {}, skipped: [] };
  }

  const resolved = await resolveTickers(client, investmentId, accountId);

  for (const ticker of tickerSymbol ?? []) {
    if (!resolved.tickers.includes(ticker)) resolved.tickers.push(ticker);
  }

  return resolved;
}

function describeSkipped(investment: SkippedInvestment): string {
  return `  - ${investment.name}${investment.isin ? ` (${investment.isin})` : ""}`;
}

function noTickerMessage(skipped: SkippedInvestment[]): string {
  if (skipped.length === 0) return "No historic quote data found.";

  return [
    "No quotes could be fetched. None of these securities has a ticker symbol:",
    "",
    ...skipped.map(describeSkipped),
  ].join("\n");
}

function skippedLines(skipped: SkippedInvestment[]): string[] {
  if (skipped.length === 0) return [];

  return [
    `Skipped ${skipped.length} security/securities with no ticker symbol:`,
    ...skipped.map(describeSkipped),
    "",
  ];
}

export function registerQuoteTools(
  server: McpServer,
  client: ApiClient
): void {
  server.registerTool(
    "get_historic_quotes",
    {
      description:
        "Get historic price data for investments. Essential for detecting quote gaps, stale prices, and sudden price jumps that cause TWROR anomalies. Investment and account IDs are resolved to ticker symbols first, then quotes are fetched without authentication, so prices come back in the security's own currency and are not converted to the user's reporting currency. Securities with no ticker symbol are listed as skipped.",
      inputSchema: {
        investmentId: z.array(z.number()).optional().describe("Investment ID(s) (max 50)"),
        accountId: z.array(z.number()).optional().describe("Account ID(s) — fetch quotes for all investments in these accounts"),
        tickerSymbol: z.array(z.string()).optional().describe("Ticker symbol(s)"),
        from: z.string().optional().describe("Start date (yyyy-MM-dd)"),
        to: z.string().optional().describe("End date (yyyy-MM-dd)"),
        interval: z.enum(["day", "week", "month", "year"]).optional().describe("Quote interval"),
      },
    },
    async ({ investmentId, accountId, tickerSymbol, from, to, interval }) => {
      try {
        const resolution = await resolveQuoteTargets(client, investmentId, accountId, tickerSymbol);

        if (resolution.tickers.length === 0) {
          return {
            content: [{ type: "text" as const, text: noTickerMessage(resolution.skipped) }],
          };
        }

        const data = await client.getAnonymous<HistoricQuoteList>("/v1/historicQuotes", {
          tickerSymbol: resolution.tickers,
          from,
          to,
          interval,
        });
        const quotesMap = data.historicQuotes ?? {};
        const entries = Object.entries(quotesMap);

        if (entries.length === 0) {
          return {
            content: [{ type: "text" as const, text: "No historic quote data found." }],
          };
        }

        const lines: string[] = skippedLines(resolution.skipped);

        for (const [ticker, quotes] of entries) {
          const name = resolution.names[ticker] ?? ticker;

          lines.push(
            `--- ${name} — ${quotes.length} quote(s) ---`
          );

          if (quotes.length === 0) {
            lines.push("  No quotes available.");
            lines.push("");
            continue;
          }

          const flags = detectQuoteAnomalies(quotes, interval);

          const values = quotes.map((q) => q.value);
          lines.push(
            `  Period: ${formatDate(quotes[0].date)} to ${formatDate(quotes[quotes.length - 1].date)}`
          );
          lines.push(`  First: ${quotes[0].value} | Last: ${quotes[quotes.length - 1].value}`);
          lines.push(`  Min: ${Math.min(...values)} | Max: ${Math.max(...values)}`);

          if (flags.length > 0) {
            lines.push("", "  --- ANOMALY FLAGS ---");
            lines.push(...flags);
          }

          lines.push("");
          const recent = quotes.slice(-20);
          lines.push(
            recent.length < quotes.length
              ? `  Last 20 of ${quotes.length} quotes:`
              : "  All quotes:"
          );
          for (const q of recent) {
            lines.push(`    ${formatDate(q.date)}: ${q.value}`);
          }

          lines.push("");
        }

        return {
          content: [{ type: "text" as const, text: lines.join("\n") }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Error getting historic quotes: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  server.registerTool(
    "get_quotes_multi_provider",
    {
      description:
        "Get current quotes from a specific data provider. Use to cross-check quote data across providers (tte, yf, ovfs, ariva, etc.) to confirm whether a quote is wrong.",
      inputSchema: {
        securityId: z.array(z.string()).describe("Security ID(s)"),
        quoteProvider: z.string().describe("Quote provider: tte, yf, ovfs, ariva, etc."),
        preferredCurrency: z.string().default("EUR").describe("Preferred currency (3-letter ISO code)"),
      },
    },
    async ({ securityId, quoteProvider, preferredCurrency }) => {
      try {
        const data = await client.get<QuoteList>("/v2/quotes", {
          securityId,
          quoteProvider,
          preferredCurrency,
        });
        const quotes = data.quotes ?? [];

        if (quotes.length === 0) {
          return {
            content: [
              {
                type: "text" as const,
                text: `No quotes returned from provider "${quoteProvider}" for the given securities.`,
              },
            ],
          };
        }

        const lines = [
          `Quotes from provider "${quoteProvider}":`,
          "",
        ];

        for (const q of quotes) {
          const parts = [`  ${q.tickerSymbol ?? "?"}`];
          if (q.last !== undefined) parts.push(`Last: ${q.last}`);
          if (q.currency) parts.push(`Currency: ${q.currency}`);
          if (q.priceUnit) parts.push(`Unit: ${q.priceUnit}`);
          if (q.lastDateTime) parts.push(`Date: ${formatDate(q.lastDateTime)}`);
          if (q.changePercentAbs !== undefined) parts.push(`Change: ${(q.changePercentAbs * 100).toFixed(2)}%`);
          if (q.stockExchangeName) parts.push(`Exchange: ${q.stockExchangeName}`);

          lines.push(parts.join(" | "));

          if (q.last !== undefined && q.last > 1000) {
            lines.push(
              `    ⚠ High quote value (${q.last}) — if this is a bond, the provider may be returning absolute prices instead of percentages.`
            );
          }
        }

        return {
          content: [{ type: "text" as const, text: lines.join("\n") }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Error getting quotes from provider: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  server.registerTool(
    "get_exchange_rates",
    {
      description:
        "Get the exchange rate between two currencies on a specific date. Use to check if currency fluctuations explain a TWROR anomaly for non-EUR investments.",
      inputSchema: {
        from: z.string().describe("Source currency (3-letter ISO code, e.g. 'USD')"),
        to: z.string().describe("Target currency (3-letter ISO code, e.g. 'EUR')"),
        date: z.string().describe("Date (yyyy-MM-dd)"),
      },
    },
    async ({ from, to, date }) => {
      try {
        const data = await client.getAnonymous<ExchangeRate>("/v1/exchangeRates", {
          from,
          to,
          date,
        });

        return {
          content: [
            {
              type: "text" as const,
              text: `Exchange rate on ${formatDate(date)}: 1 ${data.from} = ${data.rate} ${data.to}`,
            },
          ],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Error getting exchange rate: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );
}
