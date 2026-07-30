import { describe, expect, it, vi } from "vitest";

import type {
  GoogleTokenStore,
  StoredGoogleTokens,
} from "../../src/lib/drive/types";
import { RefreshingGoogleTokenProvider } from "../../src/lib/server/drive/google-token-provider";

describe("RefreshingGoogleTokenProvider", () => {
  it("refreshes expired tokens and persists the rotated token set", async () => {
    let stored: StoredGoogleTokens = {
      accessToken: "expired",
      refreshToken: "refresh-secret",
      expiresAt: 1,
    };
    const store: GoogleTokenStore = {
      read: vi.fn(async () => stored),
      write: vi.fn(async (tokens) => {
        stored = tokens;
      }),
    };
    const fetchSpy = vi.fn(async () =>
      Response.json({
        access_token: "fresh-access",
        expires_in: 3_600,
      }),
    );
    const provider = new RefreshingGoogleTokenProvider({
      clientId: "client-id",
      clientSecret: "client-secret",
      store,
      fetch: fetchSpy as unknown as typeof fetch,
      now: () => 1_000_000,
    });

    await expect(provider.getAccessToken()).resolves.toBe("fresh-access");
    expect(stored).toEqual({
      accessToken: "fresh-access",
      refreshToken: "refresh-secret",
      expiresAt: 4_600_000,
    });
    const calls = fetchSpy.mock.calls as unknown as Array<
      [RequestInfo | URL, RequestInit?]
    >;
    const body = calls[0]![1]?.body as URLSearchParams;
    expect(body.get("grant_type")).toBe("refresh_token");
  });

  it("deduplicates concurrent refresh requests", async () => {
    const store: GoogleTokenStore = {
      read: vi.fn(async () => ({
        accessToken: "expired",
        refreshToken: "refresh",
        expiresAt: 0,
      })),
      write: vi.fn(async () => undefined),
    };
    const fetchSpy = vi.fn(async () =>
      Response.json({ access_token: "fresh", expires_in: 3_600 }),
    );
    const provider = new RefreshingGoogleTokenProvider({
      clientId: "client",
      clientSecret: "secret",
      store,
      fetch: fetchSpy as unknown as typeof fetch,
      now: () => 100,
    });

    await expect(
      Promise.all([
        provider.getAccessToken(),
        provider.getAccessToken(),
        provider.getAccessToken(),
      ]),
    ).resolves.toEqual(["fresh", "fresh", "fresh"]);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});
