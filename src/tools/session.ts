import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { AuthManager } from "../api/auth.js";
import { ApiClient } from "../api/client.js";
import { logger } from "../util/logger.js";

export function registerSessionTools(
  server: McpServer,
  client: ApiClient,
  auth: AuthManager
): void {
  server.registerTool(
    "impersonate_user",
    {
      description:
        "Begin an investigation by impersonating a user. This must be called first before any other data-fetching tools. Resets the API call counter.",
      inputSchema: {
        userId: z.number().describe("The numeric user ID to impersonate"),
      },
    },
    async ({ userId }) => {
      try {
        await auth.impersonateUser(userId);
        client.resetCallCounter();

        logger.info({ userId }, "Investigation started");

        return {
          content: [
            {
              type: "text" as const,
              text: `Successfully impersonated user ${userId}. Investigation started.\n\nAPI call counter reset to 0 (limit: 50 per investigation).\nYou can now call list_accounts, get_investments, and other tools to investigate this user's portfolio.`,
            },
          ],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Error impersonating user ${userId}: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );
}
