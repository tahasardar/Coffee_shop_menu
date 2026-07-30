import { describe, expect, it, vi } from "vitest";

import {
  getAllowedAdminEmails,
  isAllowedAdminEmail,
} from "@/lib/auth/admin";
import {
  assertSameOriginMutation,
  RequestSecurityError,
} from "@/lib/security/request";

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
});

