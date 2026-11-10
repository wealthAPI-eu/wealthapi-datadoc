import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ApiClient } from "../api/client.js";
import type { Booking, PageableBookingList, PageableTransactionList, SplitExecution, Transaction } from "../api/types.js";
import { formatCurrency, formatDate, formatTable } from "../util/format.js";

export const BOOKING_TYPE_FILTERS = [
  "buy", "sell", "dividend", "split", "reverse_split", "fees",
  "cap_gains_tax", "cap_gains_tax_refund",
  "book_in", "book_out", "retained_dividend", "purchase_right",
  "carve_out", "carve_out_cashflow", "pre_tax_allowance",
] as const;

const EMPTY = "—";

function numberOrNa(value?: number): string {
  return value !== undefined && value !== null ? String(value) : "N/A";
}

function formatSplitRatio(se: SplitExecution): string {
  if (se.ratioFrom === undefined || se.ratioTo === undefined) return "N/A";
  const direction = se.isReverse ? " (reverse)" : "";
  return `${se.ratioFrom}:${se.ratioTo}${direction}`;
}

export function formatSplitExecution(se: SplitExecution, b: Booking): string {
  const parts = [
    `    Split #${numberOrNa(se.splitId)} on ${formatDate(se.splitDate ?? "")}`,
    `ratio ${formatSplitRatio(se)}`,
    `before: ${numberOrNa(se.numberOfLotsBeforeSplit)} lots @ ${numberOrNa(se.securityPriceBeforeSplit)}`,
    `after: ${numberOrNa(b.numberOfLots)} lots @ ${numberOrNa(b.securityPrice)}`,
  ];

  if (se.entryQuoteBeforeSplit !== undefined) {
    parts.push(`entry quote before: ${se.entryQuoteBeforeSplit}`);
  }

  return parts.join(" | ");
}

export function formatBooking(b: Booking): { line: string; splitLines: string[] } {
  const parts = [
    `[${b.type.toUpperCase()}] #${b.id}`,
    `value ${formatDate(b.valueDate ?? "")}`,
    `bank ${formatDate(b.bankBookingDate ?? "")}`,
  ];

  if (b.investment) {
    parts.push(`${b.investment.name ?? ""}${b.investment.isin ? ` (${b.investment.isin})` : ""}`);
  }

  if (b.numberOfLots !== undefined) parts.push(`Lots: ${b.numberOfLots}`);
  if (b.securityPrice !== undefined) parts.push(`Price: ${b.securityPrice}`);
  if (b.amount !== undefined) parts.push(`Amount: ${formatCurrency(b.amount)}`);
  if (b.exchangeRate !== undefined) parts.push(`FX: ${b.exchangeRate}`);
  if (b.taxAmount !== undefined) parts.push(`Tax: ${formatCurrency(b.taxAmount)}`);
  if (b.commission !== undefined) parts.push(`Commission: ${formatCurrency(b.commission)}`);

  parts.push(`Source: ${b.dataSource ?? EMPTY}`);
  if (b.dataConsistencyStatus) parts.push(`Status: ${b.dataConsistencyStatus}`);
  parts.push(`Ext ID: ${b.externalId ?? EMPTY}`);
  if (b.comment) parts.push(`Comment: "${b.comment}"`);

  const splitLines = (b.splits ?? []).map((se) => formatSplitExecution(se, b));

  return { line: parts.join(" | "), splitLines };
}

function detectBookingFlags(b: Booking): string[] {
  const flags: string[] = [];
  const date = formatDate(b.valueDate ?? "");

  if (b.dataConsistencyStatus === "NEGATIVE_NOL_DELTA_RESOLUTION") {
    flags.push(
      `⚠ SYSTEM-GENERATED BOOKING (ID: ${b.id}): ${date} — NEGATIVE_NOL_DELTA_RESOLUTION. ` +
        `The system auto-created this buy to prevent negative lots. This almost always indicates missing data (e.g. a missing split or book-in).`
    );
  }

  if (b.dataConsistencyStatus === "DELTA_RESOLUTION") {
    flags.push(
      `⚠ CORRECTION BOOKING (ID: ${b.id}): ${date} — DELTA_RESOLUTION. ` +
        `System-created correction to match the bank's reported position. Indicates a discrepancy in the booking history.`
    );
  }

  if (b.dataConsistencyStatus === "BOOKING_WITH_NOL_ESTIMATED") {
    flags.push(
      `⚠ ESTIMATED NOL (ID: ${b.id}): ${date} — Number of lots was estimated from historic quotes at import time. ` +
        `If the quote data was wrong then, the NOL is wrong too.`
    );
  }

  if (b.dataSource === "USER_INPUT") {
    flags.push(
      `ℹ MANUAL ENTRY (ID: ${b.id}): ${date} — This booking was manually entered by the user. Check for typos in price/lots/amount.`
    );
  }

  if (b.securityPrice === 0 && b.type !== "split" && b.type !== "reverse_split") {
    flags.push(
      `⚠ ZERO PRICE (ID: ${b.id}): ${date} — Security price is 0, which is likely incorrect.`
    );
  }

  if (
    b.numberOfLots !== undefined &&
    b.numberOfLots > 0 &&
    b.numberOfLots < 0.01 &&
    b.type !== "split" &&
    b.type !== "reverse_split"
  ) {
    flags.push(
      `⚠ TINY LOT COUNT (ID: ${b.id}): ${date} — Only ${b.numberOfLots} lots — possibly incorrect.`
    );
  }

  return flags;
}

export function bankHistoryStartLines(transactions: Transaction[]): string[] {
  const starts = new Map<number, string>();
  for (const t of transactions) {
    const warning = t.transactionHistoryMismatchWarning;
    if (warning?.startOfBankingHistory) {
      starts.set(warning.accountId ?? t.accountId ?? 0, formatDate(warning.startOfBankingHistory));
    }
  }
  if (starts.size === 0) {
    return ["Start of bank history: not reported for these transactions (only finAPI connections report it). See 'History from' in list_accounts."];
  }
  return [...starts].map(([accountId, date]) => `Start of bank history (account ${accountId}): ${date}`);
}

export function registerBookingTools(
  server: McpServer,
  client: ApiClient
): void {
  server.registerTool(
    "list_bookings",
    {
      description:
        "List bookings (buy, sell, split, dividend, etc.) for the user's investments. Essential for investigating data quality issues. Every row starts with the booking id, which is what a customer must be told to remove. Each row carries two dates: 'value' is the value date, 'bank' is the bank booking date — a customer usually quotes the second one, so check both before concluding a booking is missing. Check 'dataConsistencyStatus' and 'Source' (dataSource) on each booking; Source '—' means the backend stored none, typical for older bookings. 'Ext ID' is the bank's own booking id, and the user's comment is shown when set. Use DEPOT IDs (type '01_depot'), not cash account IDs.",
      inputSchema: {
        accountId: z.array(z.number()).optional().describe("Depot ID(s) (type '01_depot') to filter bookings"),
        investmentId: z.array(z.number()).optional().describe("Filter by investment ID(s)"),
        isin: z.string().optional().describe("Filter by ISIN"),
        type: z
          .array(z.enum(BOOKING_TYPE_FILTERS))
          .optional()
          .describe("Filter by booking type(s). A switch (fusion) is stored as a book_out of the old and a book_in of the new investment; filter on those."),
        dataConsistencyStatus: z
          .array(
            z.enum([
              "EXACT_NOL",
              "BOOKING_WITH_NOL_ESTIMATED",
              "NEGATIVE_NOL_DELTA_RESOLUTION",
              "DELTA_RESOLUTION",
            ])
          )
          .optional()
          .describe(
            "Filter by data quality. DELTA_RESOLUTION and NEGATIVE_NOL_DELTA_RESOLUTION indicate data problems."
          ),
        includeSplitDetails: z
          .boolean()
          .default(false)
          .describe("Set true to include split execution details (pre-split values)"),
        minDate: z.string().optional().describe("Start date (yyyy-MM-dd)"),
        maxDate: z.string().optional().describe("End date (yyyy-MM-dd)"),
        perPage: z.number().default(100).describe("Results per page, max 500"),
      },
    },
    async ({
      accountId,
      investmentId,
      isin,
      type,
      dataConsistencyStatus,
      includeSplitDetails,
      minDate,
      maxDate,
      perPage,
    }) => {
      try {
        const params: Record<string, string | number | boolean | string[] | number[] | undefined> = {
          accountId,
          investmentId,
          isin,
          type,
          dataConsistencyStatus,
          minDate,
          maxDate,
          perPage,
          order: ["valueDate asc"],
        };

        if (includeSplitDetails) {
          params.include = ["split"];
        }

        const data = await client.get<PageableBookingList>("/v1/bookings", params);
        const bookings = data.bookings ?? [];

        if (bookings.length === 0) {
          return {
            content: [
              {
                type: "text" as const,
                text: "No bookings found matching the criteria.",
              },
            ],
          };
        }

        const flags: string[] = [];
        const lines: string[] = [
          `Found ${bookings.length} booking(s):`,
          "",
        ];

        for (const b of bookings) {
          const { line, splitLines } = formatBooking(b);
          lines.push(line);
          lines.push(...splitLines);
          flags.push(...detectBookingFlags(b));
        }

        if (flags.length > 0) {
          lines.push("", "--- DATA QUALITY FLAGS ---");
          lines.push(...flags);
        }

        if (data.paging && data.paging.pageCount > 1) {
          lines.push(
            "",
            `Showing page ${data.paging.page} of ${data.paging.pageCount} (${data.paging.totalCount} total bookings)`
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
              text: `Error listing bookings: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  server.registerTool(
    "list_transactions",
    {
      description:
        "List cash transactions (deposits, withdrawals, interest, tax refunds, etc.). Useful for understanding cash flows that affect performance. Both the value date and the bank booking date are shown — get_account_balances accumulates on the bank booking date, so compare against that column. The header shows where the bank-delivered history starts, when the bank connection reports it. Use CASH account IDs (type '02_cash') for accountId, or use depotId to find transactions via depot's investments.",
      inputSchema: {
        accountId: z.array(z.number()).optional().describe("Cash account ID(s) (type '02_cash')"),
        depotId: z.array(z.number()).optional().describe("Depot ID(s) (type '01_depot') — finds transactions for all investments in these depots"),
        investmentId: z.array(z.number()).optional().describe("Filter by investment ID(s)"),
        type: z
          .array(z.string())
          .optional()
          .describe("Filter by type(s): withdrawal, deposit, interest, tax_refund, other_gains"),
        minDate: z.string().optional().describe("Start date (yyyy-MM-dd)"),
        maxDate: z.string().optional().describe("End date (yyyy-MM-dd)"),
        perPage: z.number().default(100).describe("Results per page, max 500"),
      },
    },
    async ({ accountId, depotId, investmentId, type, minDate, maxDate, perPage }) => {
      try {
        const data = await client.get<PageableTransactionList>("/v1/transactions", {
          accountId,
          depotId,
          investmentId,
          type,
          minDate,
          maxDate,
          perPage,
          order: "date asc",
        });
        const transactions = data.transactions ?? [];

        if (transactions.length === 0) {
          return {
            content: [{ type: "text" as const, text: "No transactions found." }],
          };
        }

        const headers = ["ID", "Value Date", "Bank Booking", "Type", "Amount", "Currency", "Counterpart", "Purpose"];
        const rows = transactions.map((t) => [
          String(t.id),
          formatDate(t.valueDate ?? ""),
          formatDate(t.bankBookingDate ?? ""),
          t.type ?? "N/A",
          t.amount !== undefined ? formatCurrency(t.amount, t.currency) : "N/A",
          t.currency ?? "N/A",
          (t.counterpartName ?? "N/A").slice(0, 30),
          (t.purpose ?? "N/A").slice(0, 40),
        ]);

        const lines = [
          `Found ${transactions.length} transaction(s):`,
          ...bankHistoryStartLines(transactions),
          "",
          formatTable(headers, rows),
        ];

        if (data.paging && data.paging.pageCount > 1) {
          lines.push(
            "",
            `Showing page ${data.paging.page} of ${data.paging.pageCount} (${data.paging.totalCount} total)`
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
              text: `Error listing transactions: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );
}
