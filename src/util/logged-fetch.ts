import { logger } from "./logger.js";

export interface LoggedFetchResult {
  status: number;
  ok: boolean;
  headers: Headers;
  /** The full response body as text (already consumed from the Response). */
  text: string;
  /** Parse the body as JSON. */
  json: <T = unknown>() => T;
}

/**
 * Drop-in logging wrapper around `fetch`.
 *
 * Logs request method/URL and response status/timing at `info` level.
 * No headers, body, or response content is logged to avoid leaking secrets.
 *
 * Returns the response body as text so callers don't need to consume
 * the stream themselves — avoids the "body already read" footgun.
 */
export async function loggedFetch(
  url: string,
  init: RequestInit & { /** Extra context for the log line */ label?: string } = {},
): Promise<LoggedFetchResult> {
  const method = init.method ?? "GET";
  const label = init.label ?? "";

  logger.info(`→ ${method} ${url}${label ? ` [${label}]` : ""}`);

  const start = Date.now();
  const res = await fetch(url, init);
  const duration = Date.now() - start;

  const text = await res.text();

  logger.info(
    `← ${res.status} ${method} ${url} (${duration}ms, ${text.length} bytes)${label ? ` [${label}]` : ""}`,
  );

  return {
    status: res.status,
    ok: res.ok,
    headers: res.headers,
    text,
    json: <T = unknown>() => JSON.parse(text) as T,
  };
}
