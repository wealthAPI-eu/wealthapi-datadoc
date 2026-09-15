import { config } from "../config.js";
import { logger } from "../util/logger.js";
import { AuthManager } from "./auth.js";

const MAX_RETRIES_5XX = 2;
const MAX_RETRIES_429 = 3;

interface RequestOptions {
  params?: Record<string, string | number | boolean | string[] | number[] | undefined>;
  body?: unknown;
  useAdminToken?: boolean;
  anonymous?: boolean;
}

export class ApiClient {
  constructor(private auth: AuthManager) {}

  async get<T>(path: string, params?: RequestOptions["params"]): Promise<T> {
    return this.execute<T>("GET", path, { params });
  }

  async getAnonymous<T>(path: string, params?: RequestOptions["params"]): Promise<T> {
    return this.execute<T>("GET", path, { params, anonymous: true });
  }

  async post<T>(path: string, body?: unknown): Promise<T> {
    return this.execute<T>("POST", path, { body });
  }

  private async execute<T>(
    method: string,
    path: string,
    options: RequestOptions = {},
    retryCount = 0,
  ): Promise<T> {
    const token = await this.resolveToken(options);

    if (!token && !options.useAdminToken && !options.anonymous) {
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
    if (!options.useAdminToken && !options.anonymous) {
      Object.assign(headers, this.auth.getImpersonationHeaders());
    }

    const fetchInit: RequestInit = { method, headers };
    if (options.body !== undefined) {
      fetchInit.body = JSON.stringify(options.body);
    }

    logger.info(`→ ${method} ${path}`);

    let res: Response;
    let text: string;
    try {
      res = await fetch(url, fetchInit);
      text = await res.text();
    } catch (err) {
      if (retryCount < MAX_RETRIES_5XX) {
        const delay = retryCount === 0 ? 500 : 1500;
        logger.warn({ method, path, attempt: retryCount + 1, delayMs: delay }, "Retrying after network error");
        await sleep(delay);
        return this.execute<T>(method, path, options, retryCount + 1);
      }
      throw new Error(`Network error calling ${method} ${path}: ${err}`);
    }

    logger.info(`← ${res.status} ${method} ${path} (${text.length} bytes)`);

    if (res.status === 401 && options.useAdminToken && retryCount === 0) {
      logger.warn({ path }, "Admin token expired, re-authenticating");
      this.auth.invalidateAdminToken();
      return this.execute<T>(method, path, options, retryCount + 1);
    }

    if (res.status === 429 && retryCount < MAX_RETRIES_429) {
      const retryAfter = res.headers.get("Retry-After");
      const delay = retryAfter
        ? parseInt(retryAfter, 10) * 1000
        : Math.pow(2, retryCount) * 1000;
      logger.warn({ method, path, delay, attempt: retryCount + 1 }, "Rate limited, backing off");
      await sleep(delay);
      return this.execute<T>(method, path, options, retryCount + 1);
    }

    if (res.status >= 500 && retryCount < MAX_RETRIES_5XX) {
      const delay = retryCount === 0 ? 500 : 1500;
      logger.warn({ method, path, status: res.status, attempt: retryCount + 1 }, "Server error, retrying");
      await sleep(delay);
      return this.execute<T>(method, path, options, retryCount + 1);
    }

    if (!res.ok) {
      throw new Error(`API error ${res.status} on ${method} ${path}: ${text}`);
    }

    return JSON.parse(text) as T;
  }

  private async resolveToken(options: RequestOptions): Promise<string | null> {
    if (options.anonymous) return null;
    if (options.useAdminToken) return this.auth.getAdminToken();

    return this.auth.getCurrentUserToken();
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
