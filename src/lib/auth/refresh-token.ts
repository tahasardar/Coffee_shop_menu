import type { JWT } from "next-auth/jwt";

const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const REFRESH_SKEW_MS = 60_000;

type GoogleTokenResponse = {
  access_token?: string;
  expires_in?: number;
  refresh_token?: string;
  error?: string;
};

export function hasUsableAccessToken(token: JWT): boolean {
  return Boolean(
    token.accessToken &&
      token.accessTokenExpiresAt &&
      Date.now() < Number(token.accessTokenExpiresAt) - REFRESH_SKEW_MS,
  );
}

export async function refreshGoogleAccessToken(token: JWT): Promise<JWT> {
  if (!token.refreshToken) {
    return { ...token, authError: "MissingRefreshToken" };
  }

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    return { ...token, authError: "MissingGoogleConfiguration" };
  }

  try {
    const response = await fetch(GOOGLE_TOKEN_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: "refresh_token",
        refresh_token: String(token.refreshToken),
      }),
      cache: "no-store",
    });

    const refreshed = (await response.json()) as GoogleTokenResponse;

    if (!response.ok || !refreshed.access_token) {
      return {
        ...token,
        accessToken: undefined,
        authError:
          refreshed.error === "invalid_grant"
            ? "GoogleAccessRevoked"
            : "TokenRefreshFailed",
      };
    }

    return {
      ...token,
      accessToken: refreshed.access_token,
      accessTokenExpiresAt:
        Date.now() + Math.max(refreshed.expires_in ?? 3_600, 60) * 1_000,
      refreshToken: refreshed.refresh_token ?? token.refreshToken,
      authError: undefined,
    };
  } catch {
    return { ...token, accessToken: undefined, authError: "TokenRefreshFailed" };
  }
}

