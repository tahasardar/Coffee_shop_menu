/** Server-only: never import this module from a Client Component. */

import { DriveError } from "@/lib/drive/errors";
import type {
  GoogleTokenProvider,
  GoogleTokenStore,
  StoredGoogleTokens,
} from "@/lib/drive/types";

interface TokenResponse {
  access_token?: unknown;
  expires_in?: unknown;
  refresh_token?: unknown;
}

export interface RefreshingGoogleTokenProviderOptions {
  clientId: string;
  clientSecret: string;
  store: GoogleTokenStore;
  fetch?: typeof fetch;
  now?: () => number;
  refreshLeewayMs?: number;
}

export class StaticGoogleTokenProvider implements GoogleTokenProvider {
  constructor(private readonly accessToken: string) {
    if (!accessToken.trim()) {
      throw new DriveError("configuration", {
        message: "A Google access token is required.",
      });
    }
  }

  async getAccessToken(): Promise<string> {
    return this.accessToken;
  }
}

/**
 * Server-only OAuth token provider. Refresh tokens live exclusively in the
 * injected encrypted/session-backed store and are never returned to clients.
 */
export class RefreshingGoogleTokenProvider
  implements GoogleTokenProvider
{
  private readonly fetchImplementation: typeof fetch;
  private readonly now: () => number;
  private readonly refreshLeewayMs: number;
  private refreshInFlight?: Promise<string>;

  constructor(
    private readonly options: RefreshingGoogleTokenProviderOptions,
  ) {
    if (!options.clientId.trim() || !options.clientSecret.trim()) {
      throw new DriveError("configuration", {
        message: "Google OAuth credentials are missing.",
      });
    }
    this.fetchImplementation = options.fetch ?? fetch;
    this.now = options.now ?? Date.now;
    this.refreshLeewayMs = options.refreshLeewayMs ?? 60_000;
  }

  async getAccessToken(
    options: { forceRefresh?: boolean } = {},
  ): Promise<string> {
    const tokens = await this.options.store.read();
    if (!tokens) throw new DriveError("unauthorized");

    const isFresh =
      tokens.accessToken.trim().length > 0 &&
      (tokens.expiresAt === undefined ||
        tokens.expiresAt > this.now() + this.refreshLeewayMs);

    if (!options.forceRefresh && isFresh) return tokens.accessToken;
    if (!tokens.refreshToken) {
      throw new DriveError("unauthorized", {
        message: "Google Drive must be reconnected to continue.",
      });
    }

    if (!this.refreshInFlight) {
      this.refreshInFlight = this.refresh(tokens).finally(() => {
        this.refreshInFlight = undefined;
      });
    }
    return this.refreshInFlight;
  }

  private async refresh(tokens: StoredGoogleTokens): Promise<string> {
    let response: Response;
    try {
      response = await this.fetchImplementation(
        "https://oauth2.googleapis.com/token",
        {
          method: "POST",
          headers: {
            "content-type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams({
            client_id: this.options.clientId,
            client_secret: this.options.clientSecret,
            refresh_token: tokens.refreshToken ?? "",
            grant_type: "refresh_token",
          }),
          cache: "no-store",
        },
      );
    } catch (cause) {
      throw new DriveError("network", {
        cause,
        retryable: true,
      });
    }

    if (!response.ok) {
      const code =
        response.status === 429
          ? "rate_limited"
          : response.status >= 500
            ? "network"
            : "unauthorized";
      throw new DriveError(code, {
        status: response.status,
        retryable: response.status === 429 || response.status >= 500,
      });
    }

    let payload: TokenResponse;
    try {
      payload = (await response.json()) as TokenResponse;
    } catch (cause) {
      throw new DriveError("invalid_response", { cause });
    }

    if (
      typeof payload.access_token !== "string" ||
      payload.access_token.length === 0
    ) {
      throw new DriveError("invalid_response");
    }

    const expiresIn =
      typeof payload.expires_in === "number" &&
      Number.isFinite(payload.expires_in)
        ? Math.max(0, payload.expires_in)
        : 3_600;
    const updated: StoredGoogleTokens = {
      accessToken: payload.access_token,
      refreshToken:
        typeof payload.refresh_token === "string"
          ? payload.refresh_token
          : tokens.refreshToken,
      expiresAt: this.now() + expiresIn * 1_000,
    };
    await this.options.store.write(updated);
    return updated.accessToken;
  }
}
