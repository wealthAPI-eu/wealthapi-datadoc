import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ApiClient } from "../api/client.js";
import type { Account, AccountList, DateValuePairList } from "../api/types.js";
import { formatCurrency, formatDate, formatTable } from "../util/format.js";
import { DEFAULT_PAGE_SIZE, pageFooter, pageOf } from "../util/paginate.js";

const EMPTY = "—";

const SYNC_HEADERS = [
  "ID", "Bank", "Connection", "Status", "Sync issues", "Last sync", "Last auto sync", "Last manual sync", "History from",
];

function dateOrEmpty(value?: string): string {
  return value ? formatDate(value) : EMPTY;
}

function yesNo(value?: boolean): string {
  if (value === undefined || value === null) return EMPTY;
  return value ? "yes" : "no";
}

export function connectionLabel(a: Account): string {
  return a.bankConnectionType ?? "manual";
}

export function syncRow(a: Account): string[] {
  return [
    String(a.id),
    a.bankName ?? EMPTY,
    connectionLabel(a),
    a.bankConnectionStatus?.status ?? EMPTY,
    yesNo(a.hasSynchronizationIssues),
    dateOrEmpty(a.lastSyncDate),
    dateOrEmpty(a.lastAutoSyncDate),
    dateOrEmpty(a.lastManualSyncDate),
    dateOrEmpty(a.initialBalanceDate),
  ];
}

export function registerAccountTools(
  server: McpServer,
  client: ApiClient
): void {
  server.registerTool(
    "list_accounts",
    {
      description:
        "List all of the user's accounts (depots, cash accounts, insurance, etc.). Call this early to understand the portfolio structure. A second table shows the bank, connection type ('manual' when the account has no bank connection), connection status, sync issues, last sync dates and 'History from' (date of the first balance, i.e. where the delivered history starts).",
      inputSchema: {},
    },
    async () => {
      try {
        const data = await client.get<AccountList>("/v1/accounts");
        const accounts = data.accounts ?? [];

        if (accounts.length === 0) {
          return {
            content: [{ type: "text" as const, text: "No accounts found for this user." }],
          };
        }

        const headers = ["ID", "Name", "Type", "Balance", "Currency", "Linked To", "Assets"];
        const rows = accounts.map((a) => {
          let linked = "";
          if (a.contraAccountId) linked = `cash→${a.contraAccountId}`;
          else if (a.depotIds && a.depotIds.length > 0) linked = `depot→${a.depotIds.join(",")}`;
          return [
            String(a.id),
            a.name ?? "N/A",
            a.type ?? "N/A",
            a.balance !== undefined ? formatCurrency(a.balance, a.currency) : "N/A",
            a.currency ?? "N/A",
            linked || "—",
            a.activeAssets !== undefined ? String(a.activeAssets) : "—",
          ];
        });

        const summary = [
          `Found ${accounts.length} account(s):`,
          "",
          formatTable(headers, rows),
          "",
          `Account types: ${[...new Set(accounts.map((a) => a.type))].join(", ")}`,
          "",
          "--- BANK CONNECTION AND SYNC ---",
          "Connection 'manual' means the account is not linked to a bank. History from is the date of the first balance.",
          "",
          formatTable(SYNC_HEADERS, accounts.map(syncRow)),
          "",
          "NOTE: Depots (01_depot) are linked to cash accounts (02_cash) via 'Linked To'.",
          "- Use DEPOT IDs for: list_bookings, get_investments, get_historic_quotes",
          "- Use CASH account IDs for: get_account_balances, list_transactions",
        ];

        return {
          content: [{ type: "text" as const, text: summary.join("\n") }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Error listing accounts: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  server.registerTool(
    "get_account_balances",
    {
      description:
        "Get accumulated balance history for cash accounts over a date range. IMPORTANT: This endpoint only works with CASH account IDs (type '02_cash'), NOT depot IDs. Use the contra account / cash account associated with a depot.",
      inputSchema: {
        id: z.array(z.number()).describe("Cash account ID(s) (type '02_cash') — NOT depot IDs"),
        from: z.string().optional().describe("Start date (yyyy-MM-dd)"),
        to: z.string().optional().describe("End date (yyyy-MM-dd)"),
        page: z.number().int().min(1).default(1).describe("Page of data points to show"),
        pageSize: z.number().int().min(1).default(DEFAULT_PAGE_SIZE).describe("Data points per page"),
      },
    },
    async ({ id, from, to, page, pageSize }) => {
      try {
        const data = await client.get<DateValuePairList>("/v1/accounts/balances", {
          id,
          from,
          to,
        });
        const pairs = data.dateValuePairs ?? [];

        if (pairs.length === 0) {
          return {
            content: [{ type: "text" as const, text: "No balance data found for the specified period." }],
          };
        }

        const lines = [
          `Balance history (${pairs.length} data points):`,
          "",
        ];

        const values = pairs.map((p) => p.value);
        const min = Math.min(...values);
        const max = Math.max(...values);
        lines.push(`Period: ${formatDate(pairs[0].date)} to ${formatDate(pairs[pairs.length - 1].date)}`);
        lines.push(`First: ${formatCurrency(pairs[0].value)}`);
        lines.push(`Last: ${formatCurrency(pairs[pairs.length - 1].value)}`);
        lines.push(`Min: ${formatCurrency(min)}`);
        lines.push(`Max: ${formatCurrency(max)}`);

        lines.push("", "Data points:");
        for (const p of pageOf(pairs, page, pageSize)) {
          lines.push(`  ${formatDate(p.date)}: ${formatCurrency(p.value)}`);
        }
        lines.push("", pageFooter(pairs.length, page, pageSize));

        return {
          content: [{ type: "text" as const, text: lines.join("\n") }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Error getting account balances: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  server.registerTool(
    "get_historic_valuations",
    {
      description:
        "Get historic portfolio valuations for one or more depots, at a specified interval. Useful for seeing how the total portfolio value changed over time.",
      inputSchema: {
        id: z.array(z.number()).describe("Depot/account ID(s)"),
        intervalType: z.enum(["day", "week", "month", "year"]).describe("Interval type"),
        startDate: z.string().describe("Start date (yyyy-MM-dd)"),
        includeCash: z.boolean().default(false).describe("Include cash position in valuation"),
        page: z.number().int().min(1).default(1).describe("Page of data points to show"),
        pageSize: z.number().int().min(1).default(DEFAULT_PAGE_SIZE).describe("Data points per page"),
      },
    },
    async ({ id, intervalType, startDate, includeCash, page, pageSize }) => {
      try {
        const data = await client.get<DateValuePairList>("/v1/accounts/historicValuations", {
          id,
          intervalType,
          startDate,
          includeCash: String(includeCash),
        });
        const pairs = data.dateValuePairs ?? [];

        if (pairs.length === 0) {
          return {
            content: [{ type: "text" as const, text: "No valuation data found." }],
          };
        }

        const values = pairs.map((p) => p.value);
        const min = Math.min(...values);
        const max = Math.max(...values);

        const lines = [
          `Historic valuations (${pairs.length} data points, ${intervalType} interval):`,
          `Period: ${formatDate(pairs[0].date)} to ${formatDate(pairs[pairs.length - 1].date)}`,
          `Cash included: ${includeCash ? "Yes" : "No"}`,
          `First: ${formatCurrency(pairs[0].value)}`,
          `Last: ${formatCurrency(pairs[pairs.length - 1].value)}`,
          `Min: ${formatCurrency(min)}`,
          `Max: ${formatCurrency(max)}`,
          "",
        ];

        const flags: string[] = [];
        for (let i = 1; i < pairs.length; i++) {
          const prev = pairs[i - 1].value;
          const curr = pairs[i].value;
          if (prev === 0) continue;
          const changePercent = ((curr - prev) / Math.abs(prev)) * 100;
          if (Math.abs(changePercent) > 10) {
            flags.push(
              `  ⚠ ${formatDate(pairs[i].date)}: ${formatCurrency(prev)} → ${formatCurrency(curr)} (${changePercent >= 0 ? "+" : ""}${changePercent.toFixed(1)}%)`
            );
          }
        }

        if (flags.length > 0) {
          lines.push("Large valuation changes (>10%):");
          lines.push(...flags);
          lines.push("");
        }

        lines.push("Data points:");
        for (const p of pageOf(pairs, page, pageSize)) {
          lines.push(`  ${formatDate(p.date)}: ${formatCurrency(p.value)}`);
        }
        lines.push("", pageFooter(pairs.length, page, pageSize));

        return {
          content: [{ type: "text" as const, text: lines.join("\n") }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Error getting historic valuations: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );
}
