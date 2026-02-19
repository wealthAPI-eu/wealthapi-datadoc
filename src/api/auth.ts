import { config } from "../config.js";
import { logger } from "../util/logger.js";
import { loggedFetch } from "../util/logged-fetch.js";
import type { LoginResponse } from "./types.js";

interface CachedToken {
  token: string;
  expiresAt: number; // epoch ms
}

export class AuthManager {
  private adminToken: CachedToken | null = null;
  private userTokens = new Map<number, CachedToken>();
  private currentUserId: number | null = null;
  private adminLoginPromise: Promise<CachedToken> | null = null;
  private bearerToken: string | null;

  constructor() {
    this.bearerToken = config.bearerToken;
    if (this.bearerToken) {
      logger.info("Using bearer token for authentication");
    }
  }

  get activeUserId(): number | null {
    return this.currentUserId;
  }

  async getAdminToken(): Promise<string> {
    // Bearer token supplied externally — caller is responsible for refresh
    if (this.bearerToken) {
      return this.bearerToken;
    }

    if (this.adminToken && Date.now() < this.adminToken.expiresAt - 60_000) {
      logger.debug({
        expiresIn: Math.round((this.adminToken.expiresAt - Date.now()) / 1000) + "s",
      }, "Using cached admin token");
      return this.adminToken.token;
    }

    // Deduplicate concurrent login calls
    if (this.adminLoginPromise) {
      logger.debug("Waiting for in-flight admin login");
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
    const res = await loggedFetch(`${config.apiBaseUrl}/v1/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: config.serviceEmail,
        password: config.servicePassword,
      }),
      label: "admin-login",
    });

    if (!res.ok) {
      throw new Error(`Admin login failed (${res.status}): ${res.text}`);
    }

    const data = res.json<LoginResponse>();
    const expiresAt = Date.now() + data.expires_in * 1000;

    logger.info({
      username: data.username,
      expiresIn: data.expires_in,
    }, "Admin login successful");

    return { token: data.access_token, expiresAt };
  }

  async impersonateUser(userId: number): Promise<string> {
    // Check cache — only use if the token is a non-empty string
    const cached = this.userTokens.get(userId);
    if (cached && cached.token && Date.now() < cached.expiresAt - 60_000) {
      logger.debug({ userId }, "Using cached token for user");
      this.currentUserId = userId;
      return cached.token;
    }

    const adminToken = await this.getAdminToken();

    const res = await loggedFetch(
      `${config.apiBaseUrl}/v1/users/${userId}/impersonate`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        label: `impersonate-user-${userId}`,
      },
    );

    if (!res.ok) {
      throw new Error(`Impersonation failed for user ${userId} (${res.status}): ${res.text}`);
    }

    const data = res.json<Record<string, unknown>>();

    // The API may return the token as "accessToken" (camelCase) or "access_token" (snake_case)
    logger.debug({
      userId,
      fields: Object.keys(data),
      hasAccessToken: "accessToken" in data,
      hasAccess_token: "access_token" in data,
      hasExpiration: "expiration" in data,
    }, "Impersonation response fields");

    const accessToken =
      (data.accessToken as string) ?? (data.access_token as string);

    if (!accessToken) {
      logger.error({
        userId,
        fields: Object.keys(data),
      }, "Impersonation response missing access token");
      throw new Error(
        `Impersonation response for user ${userId} did not contain an access token. ` +
          `Response fields: ${Object.keys(data).join(", ")}`,
      );
    }

    // expiration: could be epoch seconds (absolute) or missing
    const rawExpiration = data.expiration as number | undefined;
    let expiresAt: number;
    if (rawExpiration && rawExpiration > 1_000_000_000) {
      // Looks like an epoch timestamp in seconds
      expiresAt = rawExpiration * 1000;
    } else {
      // Fallback: 1 hour from now
      expiresAt = Date.now() + 3600_000;
    }

    const tokenEntry: CachedToken = { token: accessToken, expiresAt };
    this.userTokens.set(userId, tokenEntry);
    this.currentUserId = userId;

    logger.info({ userId, name: data.name as string }, "Impersonation successful");

    return accessToken;
  }

  getCurrentUserToken(): string | null {
    if (this.currentUserId === null) {
      logger.debug("getCurrentUserToken: no current user");
      return null;
    }
    const cached = this.userTokens.get(this.currentUserId);
    if (!cached || !cached.token) {
      logger.warn({ userId: this.currentUserId }, "getCurrentUserToken: no valid cached token");
      return null;
    }
    if (Date.now() >= cached.expiresAt - 60_000) {
      logger.warn({ userId: this.currentUserId }, "getCurrentUserToken: token expired");
      return null;
    }
    return cached.token;
  }

  invalidateAdminToken(): void {
    this.adminToken = null;
  }

  clearUserTokens(): void {
    this.userTokens.clear();
    this.currentUserId = null;
  }
}
