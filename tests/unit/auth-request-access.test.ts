import { beforeEach, describe, expect, it, vi } from "vitest";

const authMocks = vi.hoisted(() => ({
  auth: vi.fn(),
  getToken: vi.fn(),
  hasUsableAccessToken: vi.fn(),
  refreshGoogleAccessToken: vi.fn(),
  updateSession: vi.fn(),
}));

vi.mock("@/auth", () => ({
  auth: authMocks.auth,
  updateSession: authMocks.updateSession,
}));

vi.mock("next-auth/jwt", () => ({
  getToken: authMocks.getToken,
}));

vi.mock("@/lib/auth/refresh-token", () => ({
  hasUsableAccessToken: authMocks.hasUsableAccessToken,
  refreshGoogleAccessToken: authMocks.refreshGoogleAccessToken,
}));

import {
  AdminAccessError,
  requireGoogleDriveAccess,
} from "@/lib/auth/request-access";

const expiredToken = {
  sub: "google-user-1",
  email: "owner@example.com",
  googleEmailVerified: true,
  accessToken: "expired-token",
  accessTokenExpiresAt: 1,
  refreshToken: "refresh-token",
};

beforeEach(() => {
  vi.stubEnv("AUTH_SECRET", "test-auth-secret");
  vi.stubEnv("ADMIN_GOOGLE_EMAILS", "owner@example.com");
  authMocks.auth.mockReset();
  authMocks.getToken.mockReset();
  authMocks.hasUsableAccessToken.mockReset();
  authMocks.refreshGoogleAccessToken.mockReset();
  authMocks.updateSession.mockReset();
  authMocks.updateSession.mockResolvedValue({});
});

describe("Google Drive request access", () => {
  it("refreshes an expired encrypted token once and persists it", async () => {
    const refreshedToken = {
      ...expiredToken,
      accessToken: "fresh-access-token",
      accessTokenExpiresAt: Date.now() + 3_600_000,
    };
    authMocks.getToken.mockResolvedValue(expiredToken);
    authMocks.hasUsableAccessToken.mockReturnValue(false);
    authMocks.refreshGoogleAccessToken.mockResolvedValue(refreshedToken);

    await expect(
      requireGoogleDriveAccess(
        new Request("https://menu.example/api/drive/status"),
      ),
    ).resolves.toBe("fresh-access-token");

    expect(authMocks.auth).not.toHaveBeenCalled();
    expect(authMocks.refreshGoogleAccessToken).toHaveBeenCalledTimes(1);
    expect(authMocks.updateSession).toHaveBeenCalledTimes(1);
    expect(authMocks.updateSession).toHaveBeenCalledWith({
      internalAuthTokenUpdate: expect.objectContaining({
        version: 1,
        accessToken: "fresh-access-token",
        signature: expect.stringMatching(/^[a-f0-9]{64}$/),
      }),
    });
  });

  it("does not refresh or persist a usable token", async () => {
    authMocks.getToken.mockResolvedValue({
      ...expiredToken,
      accessToken: "still-usable",
    });
    authMocks.hasUsableAccessToken.mockReturnValue(true);

    await expect(
      requireGoogleDriveAccess(
        new Request("https://menu.example/api/drive/status"),
      ),
    ).resolves.toBe("still-usable");

    expect(authMocks.refreshGoogleAccessToken).not.toHaveBeenCalled();
    expect(authMocks.updateSession).not.toHaveBeenCalled();
  });

  it("rejects legacy or unverified sessions before using Google", async () => {
    authMocks.getToken.mockResolvedValue({
      ...expiredToken,
      googleEmailVerified: false,
    });

    await expect(
      requireGoogleDriveAccess(
        new Request("https://menu.example/api/drive/status"),
      ),
    ).rejects.toEqual(
      expect.objectContaining<Partial<AdminAccessError>>({
        code: "FORBIDDEN",
        status: 403,
      }),
    );

    expect(authMocks.hasUsableAccessToken).not.toHaveBeenCalled();
    expect(authMocks.refreshGoogleAccessToken).not.toHaveBeenCalled();
    expect(authMocks.updateSession).not.toHaveBeenCalled();
  });
});
