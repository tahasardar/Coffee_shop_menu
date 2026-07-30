import { beforeEach, describe, expect, it, vi } from "vitest";

import { DriveError } from "../../src/lib/drive/errors";
import type { GoogleTokenProvider } from "../../src/lib/drive/types";
import { GoogleDriveRestAdapter } from "../../src/lib/server/drive/google-drive-adapter";

const fileId = "1AbCdEfGhIjKlMnOpQrStUvWxYz";
const parentId = "9ZyXwVuTsRqPoNmLkJiHgFeDcBa";
const metadata = {
  id: fileId,
  name: "published-menu.json",
  mimeType: "application/json",
  parents: [parentId],
  appProperties: { cafeDigitalMenu: "v1", role: "published" },
  ownedByMe: true,
};

describe("GoogleDriveRestAdapter with mocked REST responses", () => {
  let tokenProvider: GoogleTokenProvider;

  beforeEach(() => {
    tokenProvider = {
      getAccessToken: vi.fn(async ({ forceRefresh } = {}) =>
        forceRefresh ? "refreshed-token" : "initial-token",
      ),
    };
  });

  it("refreshes once after a 401 and retries the request", async () => {
    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce(new Response("", { status: 401 }))
      .mockResolvedValueOnce(
        Response.json(metadata, {
          headers: { etag: '"revision-2"' },
        }),
      );
    const adapter = new GoogleDriveRestAdapter({
      tokenProvider,
      fetch: fetchSpy as unknown as typeof fetch,
      sleep: vi.fn(async () => undefined),
    });

    const file = await adapter.getFile(fileId);
    expect(file.etag).toBe('"revision-2"');
    expect(file.ownedByMe).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(tokenProvider.getAccessToken).toHaveBeenNthCalledWith(2, {
      forceRefresh: true,
    });
    const secondHeaders = new Headers(fetchSpy.mock.calls[1]![1]?.headers);
    expect(secondHeaders.get("authorization")).toBe(
      "Bearer refreshed-token",
    );
  });

  it("retries a transient response with bounded backoff", async () => {
    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json(
          {
            error: {
              errors: [{ reason: "rateLimitExceeded" }],
            },
          },
          { status: 429, headers: { "retry-after": "1" } },
        ),
      )
      .mockResolvedValueOnce(Response.json(metadata));
    const sleep = vi.fn(async () => undefined);
    const adapter = new GoogleDriveRestAdapter({
      tokenProvider,
      fetch: fetchSpy as unknown as typeof fetch,
      sleep,
      random: () => 0,
    });

    await expect(adapter.getFile(fileId)).resolves.toMatchObject({
      id: fileId,
    });
    expect(sleep).toHaveBeenCalledWith(1_000);
  });

  it("maps quota failures to a safe domain error", async () => {
    const fetchSpy = vi.fn(async () =>
      Response.json(
        {
          error: {
            message: "raw provider detail must stay internal",
            errors: [{ reason: "storageQuotaExceeded" }],
          },
        },
        { status: 403 },
      ),
    );
    const adapter = new GoogleDriveRestAdapter({
      tokenProvider,
      fetch: fetchSpy as unknown as typeof fetch,
    });

    await expect(adapter.getFile(fileId)).rejects.toMatchObject({
      code: "quota_exceeded",
      message: "The Google Drive storage quota has been exceeded.",
    });
  });

  it("escapes list-query literals instead of accepting raw query input", async () => {
    const fetchSpy = vi.fn(async () =>
      Response.json({ files: [metadata] }),
    );
    const adapter = new GoogleDriveRestAdapter({
      tokenProvider,
      fetch: fetchSpy as unknown as typeof fetch,
    });

    await adapter.findChild({
      parentId,
      name: "Owner's menu.json",
      mimeType: "application/json",
    });
    const calls = fetchSpy.mock.calls as unknown as Array<
      [RequestInfo | URL, RequestInit?]
    >;
    const requestedUrl = new URL(String(calls[0]![0]));
    expect(requestedUrl.origin).toBe("https://www.googleapis.com");
    expect(requestedUrl.searchParams.get("q")).toContain(
      "name = 'Owner\\'s menu.json'",
    );
  });

  it("uses PATCH and If-Match when replacing a stable file", async () => {
    const fetchSpy = vi.fn(async () => Response.json(metadata));
    const adapter = new GoogleDriveRestAdapter({
      tokenProvider,
      fetch: fetchSpy as unknown as typeof fetch,
    });

    await adapter.updateJsonFile(
      fileId,
      { revision: 3 },
      { expectedEtag: '"revision-2"' },
    );
    const calls = fetchSpy.mock.calls as unknown as Array<
      [RequestInfo | URL, RequestInit?]
    >;
    const [url, init] = calls[0]!;
    expect(String(url)).toContain(`/files/${fileId}?uploadType=media`);
    expect(init?.method).toBe("PATCH");
    expect(new Headers(init?.headers).get("if-match")).toBe(
      '"revision-2"',
    );
  });

  it("uses a conditional media PATCH when replacing the stable ZIP", async () => {
    const fetchSpy = vi.fn(async () =>
      Response.json({
        ...metadata,
        name: "published-menu.zip",
        mimeType: "application/zip",
      }),
    );
    const adapter = new GoogleDriveRestAdapter({
      tokenProvider,
      fetch: fetchSpy as unknown as typeof fetch,
    });

    await adapter.updateFile(
      fileId,
      new Uint8Array([0x50, 0x4b, 0x03, 0x04]),
      "application/zip",
      { expectedEtag: '"zip-revision-2"' },
    );
    const calls = fetchSpy.mock.calls as unknown as Array<
      [RequestInfo | URL, RequestInit?]
    >;
    const [url, init] = calls[0]!;
    expect(String(url)).toContain(`/files/${fileId}?uploadType=media`);
    expect(init?.method).toBe("PATCH");
    expect(new Headers(init?.headers).get("content-type")).toBe(
      "application/zip",
    );
    expect(new Headers(init?.headers).get("if-match")).toBe(
      '"zip-revision-2"',
    );
  });

  it("does not leak raw provider bodies in errors", async () => {
    const fetchSpy = vi.fn(async () =>
      Response.json(
        { error: { message: "token=super-secret" } },
        { status: 400 },
      ),
    );
    const adapter = new GoogleDriveRestAdapter({
      tokenProvider,
      fetch: fetchSpy as unknown as typeof fetch,
      maxAttempts: 1,
    });

    try {
      await adapter.getFile(fileId);
      throw new Error("Expected adapter to fail");
    } catch (error) {
      expect(error).toBeInstanceOf(DriveError);
      expect(String(error)).not.toContain("super-secret");
    }
  });
});
