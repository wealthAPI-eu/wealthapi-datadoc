import "dotenv/config";

export type LogLevel = "debug" | "info" | "warn" | "error";

export interface Config {
  apiBaseUrl: string;
  serviceEmail: string;
  servicePassword: string;
  apiToken: string | null;
  bearerToken: string | null;
  logLevel: LogLevel;
}

// Treat an unsubstituted MCPB ${user_config.x} placeholder (unset optional
// field) as absent rather than a literal credential value.
function readSecret(name: string): string | null {
  const value = process.env[name];
  if (!value || value.startsWith("${")) return null;
  return value;
}

const apiToken = readSecret("API_TOKEN");
const bearerToken = readSecret("BEARER_TOKEN");
const serviceEmail = process.env.SUPPORT_USER_EMAIL ?? "";
const servicePassword = process.env.SUPPORT_USER_PASSWORD ?? "";

if (!apiToken && !bearerToken && (!serviceEmail || !servicePassword)) {
  throw new Error(
    "Missing required environment variables: either API_TOKEN must be set, " +
      "or BEARER_TOKEN must be set, " +
      "or both SUPPORT_USER_EMAIL and SUPPORT_USER_PASSWORD must be set"
  );
}

const validLogLevels: LogLevel[] = ["debug", "info", "warn", "error"];
const rawLogLevel = (process.env.LOG_LEVEL ?? "info").toLowerCase() as LogLevel;

export const config: Config = {
  apiBaseUrl:
    process.env.RENTABLO_API_BASE_URL ?? "https://sandbox.wealthapi.eu/api",
  serviceEmail,
  servicePassword,
  apiToken,
  bearerToken,
  logLevel: validLogLevels.includes(rawLogLevel) ? rawLogLevel : "info",
};
