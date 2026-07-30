import { describe, expect, it } from "vitest";

import {
  applySignedAuthTokenUpdate,
  createSignedAuthTokenUpdate,
} from "@/lib/auth/token-update";

describe("internal auth token updates", () => {
  const currentToken = {
    sub: "google-user-1",
    email: "owner@example.com",
    refreshToken: "old-refresh-token",
    accessToken: "expired-access-token",
    accessTokenExpiresAt: 1,
    googleEmailVerified: true,
  };

  it("applies a server-signed refresh result", async () => {
    const refreshedToken = {
      ...currentToken,
      accessToken: "new-access-token",
      accessTokenExpiresAt: Date.now() + 3_600_000,
      refreshToken: "rotated-refresh-token",
    };
    const update = await createSignedAuthTokenUpdate(
      currentToken,
      refreshedToken,
      "test-auth-secret",
    );

    expect(update).not.toBeNull();
    await expect(
      applySignedAuthTokenUpdate(
        currentToken,
        update,
        "test-auth-secret",
      ),
    ).resolves.toMatchObject({
      accessToken: "new-access-token",
      refreshToken: "rotated-refresh-token",
      authError: undefined,
    });
  });

  it("rejects tampered, cross-session, and unsigned updates", async () => {
    const refreshedToken = {
      ...currentToken,
      accessToken: "new-access-token",
      accessTokenExpiresAt: Date.now() + 3_600_000,
    };
    const update = await createSignedAuthTokenUpdate(
      currentToken,
      refreshedToken,
      "test-auth-secret",
    );
    expect(update).not.toBeNull();

    await expect(
      applySignedAuthTokenUpdate(
        currentToken,
        { ...update, accessToken: "attacker-token" },
        "test-auth-secret",
      ),
    ).resolves.toBeNull();
    await expect(
      applySignedAuthTokenUpdate(
        { ...currentToken, sub: "different-user" },
        update,
        "test-auth-secret",
      ),
    ).resolves.toBeNull();
    await expect(
      applySignedAuthTokenUpdate(
        currentToken,
        {
          version: 1,
          accessToken: "attacker-token",
          accessTokenExpiresAt: Date.now() + 3_600_000,
          signature: "",
        },
        "test-auth-secret",
      ),
    ).resolves.toBeNull();
  });
});
