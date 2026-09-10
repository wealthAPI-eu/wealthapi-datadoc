import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ApiClient } from "../api/client.js";
import type { CustomPropertyList, CustomProperty, UserProfile } from "../api/types.js";

const PROFILE_LABELS: Array<[keyof UserProfile, string]> = [
  ["reportingCurrency", "Reporting currency"],
  ["investmentReportFrequency", "Investment report frequency"],
  ["investmentVisibility", "Investment visibility"],
  ["isTrackingEnabled", "Tracking enabled"],
  ["emailNotification", "Email notification"],
];

export function formatProfile(profile: UserProfile): string[] {
  const lines = PROFILE_LABELS.filter(([field]) => profile[field] !== undefined).map(
    ([field, label]) => `  ${label}: ${profile[field]}`
  );

  return lines.length > 0 ? lines : ["  No profile settings returned."];
}

export function formatCustomProperty(property: CustomProperty): string {
  return `  ${property.key}: ${JSON.stringify(property.value ?? null)}`;
}

function errorLine(label: string, reason: unknown): string {
  return `  Could not read ${label}: ${reason instanceof Error ? reason.message : String(reason)}`;
}

export function registerUserTools(server: McpServer, client: ApiClient): void {
  server.registerTool(
    "get_user_settings",
    {
      description:
        "Read the user's server-side settings: reporting currency and profile flags, plus every custom user property. These settings change the figures a user sees without anything being wrong with the data — a budget month that starts on the 15th makes a monthly evaluation look different from one starting on the 1st. Call this before concluding that a budget, tax or allowance figure is a defect.",
      inputSchema: {},
    },
    async () => {
      const [profile, properties] = await Promise.allSettled([
        client.get<UserProfile>("/v1/userProfiles"),
        client.get<CustomPropertyList>("/v1/users/properties"),
      ]);

      const lines: string[] = ["Profile:"];

      lines.push(
        ...(profile.status === "fulfilled"
          ? formatProfile(profile.value)
          : [errorLine("the user profile", profile.reason)])
      );

      lines.push("");

      if (properties.status === "rejected") {
        lines.push("Custom properties:", errorLine("the user properties", properties.reason));
      } else {
        const customProperties = properties.value.customProperties ?? [];
        lines.push(`Custom properties (${customProperties.length}):`);
        lines.push(
          ...(customProperties.length > 0
            ? customProperties.map(formatCustomProperty)
            : ["  None set — the user is on the platform defaults."])
        );
      }

      const failed = profile.status === "rejected" && properties.status === "rejected";

      return {
        content: [{ type: "text" as const, text: lines.join("\n") }],
        ...(failed ? { isError: true } : {}),
      };
    }
  );
}
