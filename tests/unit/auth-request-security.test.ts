import { describe, expect, it, vi } from "vitest";

import {
  getAllowedAdminEmails,
  isAllowedAdminEmail,
  isAuthorizedAdminUser,
  isAllowedVerifiedGoogleProfile,
} from "@/lib/auth/admin";
import {
  assertSameOriginMutation,
  RequestSecurityError,
} from "@/lib/security/request";
import { safeInternalRedirect } from "@/lib/security/redirect";

describe("administrator allowlist", () => {
  it("matches normalized exact email addresses only", () => {
    vi.stubEnv(
      "ADMIN_GOOGLE_EMAILS",
      " Owner@Example.com,barista@example.com ",
    );

    expect([...getAllowedAdminEmails()]).toEqual([
      "owner@example.com",
      "barista@example.com",
    ]);
    expect(isAllowedAdminEmail("OWNER@example.com")).toBe(true);
    expect(isAllowedAdminEmail("attacker+owner@example.com")).toBe(false);
    expect(isAllowedAdminEmail(null)).toBe(false);
  });

  it("denies everyone when the server allowlist is empty", () => {
    vi.stubEnv("ADMIN_GOOGLE_EMAILS", "");
    expect(isAllowedAdminEmail("owner@example.com")).toBe(false);
  });

  it("requires Google's verified-email claim as well as the allowlist", () => {
    vi.stubEnv("ADMIN_GOOGLE_EMAILS", "owner@example.com");

    expect(
      isAllowedVerifiedGoogleProfile({
        email: "OWNER@example.com",
        email_verified: true,
      }),
    ).toBe(true);
    expect(
      isAllowedVerifiedGoogleProfile({
        email: "owner@example.com",
        email_verified: false,
      }),
    ).toBe(false);
    expect(
      isAllowedVerifiedGoogleProfile({
        email: "owner@example.com",
        email_verified: "true",
      }),
    ).toBe(false);
    expect(
      isAllowedVerifiedGoogleProfile({
        email: "owner@example.com",
      }),
    ).toBe(false);
  });

  it("does not treat an allowlisted legacy session as an authorized admin", () => {
    vi.stubEnv("ADMIN_GOOGLE_EMAILS", "owner@example.com");

    expect(
      isAuthorizedAdminUser({
        email: "owner@example.com",
        isAdmin: false,
      }),
    ).toBe(false);
    expect(
      isAuthorizedAdminUser({
        email: "owner@example.com",
        isAdmin: true,
      }),
    ).toBe(true);
  });
});

describe("mutation origin protection", () => {
  it("accepts same-origin mutations", () => {
    expect(() =>
      assertSameOriginMutation(
        new Request("https://menu.example/api/drive/draft", {
          method: "PUT",
          headers: {
            origin: "https://menu.example",
            "sec-fetch-site": "same-origin",
          },
        }),
      ),
    ).not.toThrow();
  });

  it("blocks cross-site mutations", () => {
    expect(() =>
      assertSameOriginMutation(
        new Request("https://menu.example/api/drive/publish", {
          method: "POST",
          headers: {
            origin: "https://attacker.example",
            "sec-fetch-site": "cross-site",
          },
        }),
      ),
    ).toThrow(RequestSecurityError);
  });

  it("uses the configured origin rather than the request Host in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AUTH_URL", "https://menu.example/admin");

    expect(() =>
      assertSameOriginMutation(
        new Request("https://untrusted-host.example/api/drive/draft", {
          method: "PUT",
          headers: {
            origin: "https://menu.example",
            "sec-fetch-site": "same-origin",
          },
        }),
      ),
    ).not.toThrow();

    expect(() =>
      assertSameOriginMutation(
        new Request("https://untrusted-host.example/api/drive/draft", {
          method: "PUT",
          headers: {
            origin: "https://untrusted-host.example",
            "sec-fetch-site": "same-origin",
          },
        }),
      ),
    ).toThrow(RequestSecurityError);
  });

  it("requires both a configured origin and an Origin header in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AUTH_URL", "");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");

    expect(() =>
      assertSameOriginMutation(
        new Request("https://menu.example/api/drive/draft", {
          method: "PUT",
        }),
      ),
    ).toThrow(
      expect.objectContaining({
        status: 503,
      }),
    );

    vi.stubEnv("AUTH_URL", "https://menu.example");
    expect(() =>
      assertSameOriginMutation(
        new Request("https://menu.example/api/drive/draft", {
          method: "PUT",
        }),
      ),
    ).toThrow(
      expect.objectContaining({
        status: 403,
      }),
    );
  });
});

describe("authentication redirects", () => {
  it("preserves internal callbacks and rejects external-looking paths", () => {
    expect(safeInternalRedirect("/admin/items?tab=hidden", "/admin")).toBe(
      "/admin/items?tab=hidden",
    );
    expect(safeInternalRedirect("//attacker.example", "/admin")).toBe(
      "/admin",
    );
    expect(safeInternalRedirect("/\\attacker.example", "/admin")).toBe(
      "/admin",
    );
    expect(
      safeInternalRedirect("https://attacker.example", "/admin"),
    ).toBe("/admin");
  });
});
