import "dotenv/config";

export type LogLevel = "debug" | "info" | "warn" | "error";

export interface Config {
  apiBaseUrl: string;
  serviceEmail: string;
  servicePassword: string;
  bearerToken: string | null;
  logLevel: LogLevel;
}

const bearerToken = process.env.BEARER_TOKEN ?? null;
const serviceEmail = process.env.SUPPORT_USER_EMAIL ?? "";
const servicePassword = process.env.SUPPORT_USER_PASSWORD ?? "";

if (!bearerToken && (!serviceEmail || !servicePassword)) {
  throw new Error(
    "Missing required environment variables: either BEARER_TOKEN must be set, " +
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
  bearerToken,
  logLevel: validLogLevels.includes(rawLogLevel) ? rawLogLevel : "info",
};
