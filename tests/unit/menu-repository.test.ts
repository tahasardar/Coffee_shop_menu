import { beforeEach, describe, expect, it, vi } from "vitest";

import { mockMenu } from "../../src/lib/menu";
import {
  clearPublicMenuMemoryCache,
  getPublicMenu,
} from "../../src/lib/menu/repository";

const fileId = "1AbCdEfGhIjKlMnOpQrStUvWxYz";

describe("public menu repository", () => {
  beforeEach(() => {
    clearPublicMenuMemoryCache();
  });

  it("loads and validates the configured public Drive JSON", async () => {
    const fetchSpy = vi.fn(async () =>
      Response.json(mockMenu, {
        headers: { "content-type": "application/json" },
      }),
    );

    await expect(
      getPublicMenu({
        fileId,
        apiKey: "restricted-key",
        fetch: fetchSpy as unknown as typeof fetch,
        allowMockFallback: false,
      }),
    ).resolves.toEqual(mockMenu);

    const calls = fetchSpy.mock.calls as unknown as Array<
      [RequestInfo | URL, RequestInit?]
    >;
    const url = new URL(String(calls[0]![0]));
    expect(url.origin).toBe("https://www.googleapis.com");
    expect(url.searchParams.get("alt")).toBe("media");
    expect(url.searchParams.get("key")).toBe("restricted-key");
    expect(new Headers(calls[0]![1]?.headers).has("authorization")).toBe(
      false,
    );
  });

  it("serves the last valid in-memory menu during a temporary failure", async () => {
    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce(Response.json(mockMenu))
      .mockResolvedValueOnce(new Response("", { status: 503 }));
    const options = {
      fileId,
      apiKey: "restricted-key",
      fetch: fetchSpy as unknown as typeof fetch,
      allowMockFallback: false,
    };

    await getPublicMenu(options);
    await expect(getPublicMenu(options)).resolves.toEqual(mockMenu);
  });

  it("rejects invalid IDs before making any outbound request", async () => {
    const fetchSpy = vi.fn();
    await expect(
      getPublicMenu({
        fileId: "https://attacker.example/proxy",
        apiKey: "restricted-key",
        fetch: fetchSpy as unknown as typeof fetch,
        allowMockFallback: false,
      }),
    ).rejects.toMatchObject({ code: "configuration" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("uses the local fixture only when fallback is explicitly allowed", async () => {
    await expect(
      getPublicMenu({
        fileId: undefined,
        apiKey: undefined,
        allowMockFallback: true,
      }),
    ).resolves.toEqual(mockMenu);
  });
});

