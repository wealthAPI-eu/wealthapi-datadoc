import { config } from "../config.js";
import { logger } from "../util/logger.js";
import { loggedFetch } from "../util/logged-fetch.js";
import { AuthManager } from "./auth.js";

const MAX_CALLS_PER_INVESTIGATION = 50;
const MAX_RETRIES_5XX = 2;
const MAX_RETRIES_429 = 3;

interface RequestOptions {
  params?: Record<string, string | number | boolean | string[] | number[] | undefined>;
  body?: unknown;
  useAdminToken?: boolean;
}

export class ApiClient {
  private callCounter = 0;

  constructor(private auth: AuthManager) {}

  get callCount(): number {
    return this.callCounter;
  }

  resetCallCounter(): void {
    this.callCounter = 0;
  }

  async get<T>(path: string, params?: RequestOptions["params"]): Promise<T> {
    return this.request<T>("GET", path, { params });
  }

  async post<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>("POST", path, { body });
  }

  private async request<T>(
    method: string,
    path: string,
    options: RequestOptions = {},
  ): Promise<T> {
    if (this.callCounter >= MAX_CALLS_PER_INVESTIGATION) {
      throw new Error(
        `API call limit reached (${MAX_CALLS_PER_INVESTIGATION} calls per investigation). ` +
          "Please start a new investigation with impersonate_user to reset the counter.",
      );
    }
    this.callCounter++;

    return this.executeWithRetry<T>(method, path, options);
  }

  private async executeWithRetry<T>(
    method: string,
    path: string,
    options: RequestOptions,
    retryCount = 0,
  ): Promise<T> {
    const token = options.useAdminToken
      ? await this.auth.getAdminToken()
      : this.auth.getCurrentUserToken();

    if (!token && !options.useAdminToken) {
      throw new Error(
        "No user is currently impersonated. Call impersonate_user first.",
      );
    }

    const url = this.buildUrl(path, options.params);
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }

    const fetchInit: RequestInit & { label?: string } = { method, headers };
    if (options.body !== undefined) {
      fetchInit.body = JSON.stringify(options.body);
    }
    fetchInit.label = `#${this.callCounter}${retryCount > 0 ? ` retry=${retryCount}` : ""}`;

    let res;
    try {
      res = await loggedFetch(url, fetchInit);
    } catch (err) {
      if (retryCount < MAX_RETRIES_5XX) {
        const delay = retryCount === 0 ? 500 : 1500;
        logger.warn({ method, path, attempt: retryCount + 1, delayMs: delay }, "Retrying after network error");
        await sleep(delay);
        return this.executeWithRetry<T>(method, path, options, retryCount + 1);
      }
      throw new Error(`Network error calling ${method} ${path}: ${err}`);
    }

    if (res.status === 401 && options.useAdminToken && retryCount === 0) {
      logger.warn({ path }, "Admin token expired, re-authenticating");
      this.auth.invalidateAdminToken();
      return this.executeWithRetry<T>(method, path, options, retryCount + 1);
    }

    if (res.status === 429 && retryCount < MAX_RETRIES_429) {
      const retryAfter = res.headers.get("Retry-After");
      const delay = retryAfter
        ? parseInt(retryAfter, 10) * 1000
        : Math.pow(2, retryCount) * 1000;
      logger.warn({ method, path, delay, attempt: retryCount + 1 }, "Rate limited, backing off");
      await sleep(delay);
      return this.executeWithRetry<T>(method, path, options, retryCount + 1);
    }

    if (res.status >= 500 && retryCount < MAX_RETRIES_5XX) {
      const delay = retryCount === 0 ? 500 : 1500;
      logger.warn({ method, path, status: res.status, attempt: retryCount + 1 }, "Server error, retrying");
      await sleep(delay);
      return this.executeWithRetry<T>(method, path, options, retryCount + 1);
    }

    if (!res.ok) {
      throw new Error(`API error ${res.status} on ${method} ${path}: ${res.text}`);
    }

    return res.json<T>();
  }

  private buildUrl(
    path: string,
    params?: RequestOptions["params"],
  ): string {
    const url = new URL(`${config.apiBaseUrl}${path}`);

    if (params) {
      for (const [key, value] of Object.entries(params)) {
        if (value === undefined || value === null) continue;

        if (Array.isArray(value)) {
          for (const item of value) {
            url.searchParams.append(key, String(item));
          }
        } else {
          url.searchParams.append(key, String(value));
        }
      }
    }

    return url.toString();
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
