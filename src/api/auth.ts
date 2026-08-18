import { config } from "../config.js";
import { logger } from "../util/logger.js";
import { ImpersonationResult } from "./impersonation-result.js";

interface LoginResponse {
  access_token: string;
  expires_in: number;
  username: string;
}

interface CachedToken {
  token: string;
  expiresAt: number;
  directTokenMode: boolean;
}

const API_TOKEN_PREFIX = "wapi_key_";

export class AuthManager {
  private adminToken: CachedToken | null = null;
  private userTokens = new Map<number, CachedToken>();
  private currentUserId: number | null = null;
  private adminLoginPromise: Promise<CachedToken> | null = null;
  private apiToken: string | null;
  private bearerToken: string | null;

  constructor() {
    this.apiToken = config.apiToken;
    this.bearerToken = config.bearerToken;
    if (this.apiToken) {
      if (!this.apiToken.startsWith(API_TOKEN_PREFIX)) {
        logger.warn(
          `API_TOKEN does not start with "${API_TOKEN_PREFIX}" — check that a wealthAPI API token (not a bearer JWT) was provided.`
        );
      }
      logger.info(
        "Using API token for authentication (impersonation via X-On-Behalf-Of-User header)"
      );
    } else if (this.bearerToken) {
      logger.info("Using bearer token for authentication");
    }
  }

  get activeUserId(): number | null {
    return this.currentUserId;
  }

  async getAdminToken(): Promise<string> {
    if (this.apiToken) {
      return this.apiToken;
    }

    if (this.bearerToken) {
      return this.bearerToken;
    }

    if (this.adminToken && Date.now() < this.adminToken.expiresAt - 60_000) {
      return this.adminToken.token;
    }

    // Deduplicate concurrent login calls
    if (this.adminLoginPromise) {
      const cached = await this.adminLoginPromise;
      return cached.token;
    }

    logger.info("Admin token expired or missing, logging in");
    this.adminLoginPromise = this.performAdminLogin();
    try {
      this.adminToken = await this.adminLoginPromise;
      return this.adminToken.token;
    } finally {
      this.adminLoginPromise = null;
    }
  }

  private async performAdminLogin(): Promise<CachedToken> {
    const url = `${config.apiBaseUrl}/v1/login`;
    logger.info(`→ POST ${url}`);

    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: config.serviceEmail,
        password: config.servicePassword,
      }),
    });
    const text = await res.text();

    logger.info(`← ${res.status} POST /v1/login (${text.length} bytes)`);

    if (!res.ok) {
      throw new Error(`Admin login failed (${res.status}): ${text}`);
    }

    const data = JSON.parse(text) as LoginResponse;
    const expiresAt = Date.now() + data.expires_in * 1000;

    logger.info({ username: data.username, expiresIn: data.expires_in }, "Admin login successful");

    return { token: data.access_token, expiresAt, directTokenMode: false };
  }

  async impersonateUser(userId: number): Promise<ImpersonationResult> {
    if (this.apiToken) {
      this.currentUserId = userId;
      logger.info({ userId }, "Impersonating via API token (X-On-Behalf-Of-User)");
      return { token: this.apiToken, directTokenMode: false };
    }

    const cached = this.userTokens.get(userId);
    if (cached && cached.token && Date.now() < cached.expiresAt - 60_000) {
      this.currentUserId = userId;
      return { token: cached.token, directTokenMode: cached.directTokenMode };
    }

    const adminToken = await this.getAdminToken();

    const url = `${config.apiBaseUrl}/v1/users/${userId}/impersonate`;
    logger.info(`→ POST ${url}`);

    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${adminToken}`,
        "Content-Type": "application/json",
      },
    });
    const text = await res.text();

    logger.info(`← ${res.status} POST /v1/users/${userId}/impersonate (${text.length} bytes)`);

    if (!res.ok) {
      if (res.status === 403 && this.bearerToken) {
        return this.fallbackToDirectToken(userId);
      }
      throw new Error(`Impersonation failed for user ${userId} (${res.status}): ${text}`);
    }

    const data = JSON.parse(text) as Record<string, unknown>;

    // API may return "accessToken" (camelCase) or "access_token" (snake_case)
    const accessToken =
      (data.accessToken as string) ?? (data.access_token as string);

    if (!accessToken) {
      throw new Error(
        `Impersonation response for user ${userId} did not contain an access token. ` +
          `Response fields: ${Object.keys(data).join(", ")}`,
      );
    }

    // expiration: epoch seconds (absolute) or missing
    const rawExpiration = data.expiration as number | undefined;
    let expiresAt: number;
    if (rawExpiration && rawExpiration > 1_000_000_000) {
      expiresAt = rawExpiration * 1000;
    } else {
      expiresAt = Date.now() + 3600_000;
    }

    const tokenEntry: CachedToken = { token: accessToken, expiresAt, directTokenMode: false };
    this.userTokens.set(userId, tokenEntry);
    this.currentUserId = userId;

    logger.info({ userId, name: data.name as string }, "Impersonation successful");

    return { token: accessToken, directTokenMode: false };
  }

  getCurrentUserToken(): string | null {
    if (this.currentUserId === null) return null;

    if (this.apiToken) return this.apiToken;

    const cached = this.userTokens.get(this.currentUserId);
    if (!cached || !cached.token) return null;
    if (Date.now() >= cached.expiresAt - 60_000) {
      logger.warn({ userId: this.currentUserId }, "User token expired");
      return null;
    }
    return cached.token;
  }

  private fallbackToDirectToken(userId: number): ImpersonationResult {
    logger.warn({ userId }, "Impersonation returned 403, falling back to direct token mode");
    const expiresAt = Date.now() + 3600_000;
    this.userTokens.set(userId, { token: this.bearerToken!, expiresAt, directTokenMode: true });
    this.currentUserId = userId;
    return { token: this.bearerToken!, directTokenMode: true };
  }

  getImpersonationHeaders(): Record<string, string> {
    if (this.apiToken && this.currentUserId !== null) {
      return { "X-On-Behalf-Of-User": String(this.currentUserId) };
    }
    return {};
  }

  invalidateAdminToken(): void {
    this.adminToken = null;
  }

  clearUserTokens(): void {
    this.userTokens.clear();
    this.currentUserId = null;
  }
}
