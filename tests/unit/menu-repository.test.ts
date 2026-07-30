import { createHash } from "node:crypto";

import { strToU8, zipSync } from "fflate";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { mockMenu } from "../../src/lib/menu";
import {
  clearPublicMenuMemoryCache,
  getPublicAssetResourceKey,
  getPublicMenu,
} from "../../src/lib/menu/repository";
import { googleDriveFolderChildrenFields } from "../../src/lib/security/urls";

const folderId = "1FolderAbCdEfGhIjKlMnOpQrStUv";
const otherFolderId = "2FolderAbCdEfGhIjKlMnOpQrStU";
const menuFileId = "1MenuAbCdEfGhIjKlMnOpQrStUvWx";
const manifestFileId = "1ManifestAbCdEfGhIjKlMnOpQrSt";
const assetFileId = "1AssetAbCdEfGhIjKlMnOpQrStUvW";
const zipFileId = "1ZipAbCdEfGhIjKlMnOpQrStUvWxY";
const legacyFileId = "9ZyXwVuTsRqPoNmLkJiHgFeDcBa";
const folderResourceKey = "0-folderResourceKey";
const menuResourceKey = "0-menuResourceKey";
const manifestResourceKey = "0-manifestResourceKey";
const assetResourceKey = "0-assetResourceKey";
const modifiedTime = "2026-07-30T08:00:00.000Z";

function checksums(bytes: Uint8Array) {
  return {
    md5Checksum: createHash("md5").update(bytes).digest("hex"),
    sha256Checksum: createHash("sha256").update(bytes).digest("hex"),
  };
}

function folderChild({
  id,
  name,
  bytes,
  resourceKey,
}: {
  id: string;
  name: string;
  bytes: Uint8Array;
  resourceKey?: string;
}) {
  return {
    id,
    name,
    mimeType: "application/json",
    size: String(bytes.byteLength),
    ...checksums(bytes),
    modifiedTime,
    version: "7",
    parents: [folderId],
    trashed: false,
    ...(resourceKey ? { resourceKey } : {}),
  };
}

function listingResponse(
  menuBytes: Uint8Array,
  {
    files = [
      folderChild({
        id: menuFileId,
        name: "published-menu.json",
        bytes: menuBytes,
        resourceKey: menuResourceKey,
      }),
    ],
    nextPageToken,
  }: {
    files?: unknown[];
    nextPageToken?: string;
  } = {},
): Response {
  return Response.json({
    kind: "drive#fileList",
    incompleteSearch: false,
    ...(nextPageToken ? { nextPageToken } : {}),
    files,
  });
}

function jsonBytesResponse(bytes: Uint8Array): Response {
  return new Response(Buffer.from(bytes), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-length": String(bytes.byteLength),
    },
  });
}

function archiveFor(menu = mockMenu) {
  const menuBytes = strToU8(JSON.stringify(menu));
  const manifest = {
    schemaVersion: 1,
    format: "cafe-digital-menu-publish",
    revision: menu.revision,
    publishedAt: menu.publishedAt,
    menuPath: "published-menu.json",
    menuSha256: createHash("sha256").update(menuBytes).digest("hex"),
  };
  return zipSync(
    {
      "published-menu.json": menuBytes,
      "manifest.json": strToU8(JSON.stringify(manifest)),
    },
    { level: 6 },
  );
}

function archiveResponse(archive = archiveFor()): Response {
  return new Response(Buffer.from(archive), {
    headers: { "content-type": "application/zip" },
  });
}

describe("public menu repository", () => {
  beforeEach(() => {
    vi.stubEnv("DATA_DRIVE_LINK", "");
    vi.stubEnv("GOOGLE_DRIVE_PUBLISHED_MENU_ZIP_FILE_ID", "");
    vi.stubEnv("GOOGLE_DRIVE_PUBLISHED_MENU_FILE_ID", "");
    vi.stubEnv("GOOGLE_DRIVE_PUBLIC_API_KEY", "");
    clearPublicMenuMemoryCache();
  });

  it("loads the canonical folder from a strict share URL and resource keys", async () => {
    const menuBytes = strToU8(JSON.stringify(mockMenu));
    const fetchSpy = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      return url.pathname === "/drive/v3/files"
        ? listingResponse(menuBytes)
        : jsonBytesResponse(menuBytes);
    });
    const shareUrl =
      `https://drive.google.com/drive/folders/${folderId}` +
      `?resourcekey=${folderResourceKey}&usp=sharing`;

    await expect(
      getPublicMenu({
        folderId: shareUrl,
        zipFileId,
        fileId: legacyFileId,
        apiKey: "restricted-key",
        fetch: fetchSpy as unknown as typeof fetch,
        allowMockFallback: false,
      }),
    ).resolves.toEqual(mockMenu);

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    const calls = fetchSpy.mock.calls as unknown as Array<
      [RequestInfo | URL, RequestInit?]
    >;
    const listUrl = new URL(String(calls[0]![0]));
    expect(listUrl.origin).toBe("https://www.googleapis.com");
    expect(listUrl.pathname).toBe("/drive/v3/files");
    expect(listUrl.searchParams.get("q")).toBe(
      `'${folderId}' in parents and trashed = false`,
    );
    expect(listUrl.searchParams.get("spaces")).toBe("drive");
    expect(listUrl.searchParams.get("pageSize")).toBe("100");
    expect(listUrl.searchParams.get("fields")).toBe(
      googleDriveFolderChildrenFields,
    );
    expect(listUrl.searchParams.has("corpora")).toBe(false);
    expect(listUrl.searchParams.get("key")).toBe("restricted-key");
    expect(
      new Headers(calls[0]![1]?.headers).get(
        "x-goog-drive-resource-keys",
      ),
    ).toBe(`${folderId}/${folderResourceKey}`);
    expect(calls[0]![1]?.redirect).toBe("error");

    const menuUrl = new URL(String(calls[1]![0]));
    expect(menuUrl.pathname).toBe(`/drive/v3/files/${menuFileId}`);
    expect(menuUrl.searchParams.get("alt")).toBe("media");
    expect(
      new Headers(calls[1]![1]?.headers).get(
        "x-goog-drive-resource-keys",
      ),
    ).toBe(
      `${folderId}/${folderResourceKey},${menuFileId}/${menuResourceKey}`,
    );
  });

  it("requires the API key for canonical folder listing", async () => {
    const fetchSpy = vi.fn();
    await expect(
      getPublicMenu({
        folderId,
        zipFileId: "",
        fileId: "",
        apiKey: "",
        fetch: fetchSpy as unknown as typeof fetch,
        allowMockFallback: false,
      }),
    ).rejects.toMatchObject({ code: "configuration" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("rejects duplicate canonical JSON children and incomplete listings", async () => {
    const menuBytes = strToU8(JSON.stringify(mockMenu));
    const child = folderChild({
      id: menuFileId,
      name: "published-menu.json",
      bytes: menuBytes,
    });
    const duplicate = { ...child, id: legacyFileId };
    const fetchDuplicate = vi.fn(async () =>
      listingResponse(menuBytes, { files: [child, duplicate] }),
    );

    await expect(
      getPublicMenu({
        folderId,
        apiKey: "restricted-key",
        fetch: fetchDuplicate as unknown as typeof fetch,
        allowMockFallback: false,
      }),
    ).rejects.toMatchObject({ code: "invalid_response" });
    expect(fetchDuplicate).toHaveBeenCalledTimes(1);

    const fetchIncomplete = vi.fn(async () =>
      listingResponse(menuBytes, { nextPageToken: "another-page" }),
    );
    await expect(
      getPublicMenu({
        folderId,
        apiKey: "restricted-key",
        fetch: fetchIncomplete as unknown as typeof fetch,
        allowMockFallback: false,
      }),
    ).rejects.toMatchObject({ code: "invalid_response" });
    expect(fetchIncomplete).toHaveBeenCalledTimes(1);
  });

  it("caches parsed folder JSON by Drive metadata and serves last-known on failure", async () => {
    const menuBytes = strToU8(JSON.stringify(mockMenu));
    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce(listingResponse(menuBytes))
      .mockResolvedValueOnce(jsonBytesResponse(menuBytes))
      .mockResolvedValueOnce(listingResponse(menuBytes))
      .mockResolvedValueOnce(new Response("", { status: 503 }));
    const options = {
      folderId,
      apiKey: "restricted-key",
      fetch: fetchSpy as unknown as typeof fetch,
      allowMockFallback: false,
    };

    await getPublicMenu(options);
    await expect(getPublicMenu(options)).resolves.toEqual(mockMenu);
    expect(fetchSpy).toHaveBeenCalledTimes(3);
    await expect(getPublicMenu(options)).resolves.toEqual(mockMenu);
    expect(fetchSpy).toHaveBeenCalledTimes(4);
  });

  it("validates an advisory manifest and scopes asset resource keys to the folder", async () => {
    const menu = structuredClone(mockMenu);
    menu.items[0]!.imageFileId = assetFileId;
    const menuBytes = strToU8(JSON.stringify(menu));
    const menuSha256 = checksums(menuBytes).sha256Checksum;
    const manifest = {
      schemaVersion: 1,
      format: "cafe-digital-menu-folder-publish",
      revision: menu.revision,
      publishedAt: menu.publishedAt,
      menuPath: "published-menu.json",
      menuSha256,
      files: [
        {
          path: "published-menu.json",
          fileId: menuFileId,
          resourceKey: menuResourceKey,
          mimeType: "application/json",
          size: menuBytes.byteLength,
          sha256: menuSha256,
        },
        {
          path: "assets/item.webp",
          fileId: assetFileId,
          resourceKey: assetResourceKey,
          mimeType: "image/webp",
          size: 4,
          sha256: "a".repeat(64),
        },
      ],
    };
    const manifestBytes = strToU8(JSON.stringify(manifest));
    const files = [
      folderChild({
        id: menuFileId,
        name: "published-menu.json",
        bytes: menuBytes,
        resourceKey: menuResourceKey,
      }),
      folderChild({
        id: manifestFileId,
        name: "manifest.json",
        bytes: manifestBytes,
        resourceKey: manifestResourceKey,
      }),
    ];
    const fetchSpy = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname === "/drive/v3/files") {
        return listingResponse(menuBytes, { files });
      }
      return url.pathname.endsWith(`/${manifestFileId}`)
        ? jsonBytesResponse(manifestBytes)
        : jsonBytesResponse(menuBytes);
    });
    const shareUrl =
      `https://drive.google.com/drive/folders/${folderId}` +
      `?resourcekey=${folderResourceKey}&usp=sharing`;

    await expect(
      getPublicMenu({
        folderId: shareUrl,
        apiKey: "restricted-key",
        fetch: fetchSpy as unknown as typeof fetch,
        allowMockFallback: false,
      }),
    ).resolves.toEqual(menu);

    expect(getPublicAssetResourceKey(assetFileId, shareUrl)).toBe(
      assetResourceKey,
    );
    expect(
      getPublicAssetResourceKey(
        assetFileId,
        `https://drive.google.com/drive/folders/${otherFolderId}`,
      ),
    ).toBeUndefined();
    const manifestCall = fetchSpy.mock.calls[2] as unknown as [
      RequestInfo | URL,
      RequestInit,
    ];
    expect(
      new Headers(manifestCall[1].headers).get(
        "x-goog-drive-resource-keys",
      ),
    ).toBe(
      `${folderId}/${folderResourceKey},${manifestFileId}/${manifestResourceKey}`,
    );
  });

  it("never lets a stale advisory manifest block canonical JSON", async () => {
    const menuBytes = strToU8(JSON.stringify(mockMenu));
    const staleManifestBytes = strToU8(
      JSON.stringify({
        schemaVersion: 1,
        format: "cafe-digital-menu-folder-publish",
        revision: mockMenu.revision + 1,
        publishedAt: mockMenu.publishedAt,
        menuPath: "published-menu.json",
        menuSha256: "0".repeat(64),
        files: [],
      }),
    );
    const files = [
      folderChild({
        id: menuFileId,
        name: "published-menu.json",
        bytes: menuBytes,
      }),
      folderChild({
        id: manifestFileId,
        name: "manifest.json",
        bytes: staleManifestBytes,
      }),
    ];
    const fetchSpy = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname === "/drive/v3/files") {
        return listingResponse(menuBytes, { files });
      }
      return url.pathname.endsWith(`/${manifestFileId}`)
        ? jsonBytesResponse(staleManifestBytes)
        : jsonBytesResponse(menuBytes);
    });

    await expect(
      getPublicMenu({
        folderId,
        apiKey: "restricted-key",
        fetch: fetchSpy as unknown as typeof fetch,
        allowMockFallback: false,
      }),
    ).resolves.toEqual(mockMenu);
  });

  it("keeps ZIP and standalone JSON as migration fallbacks", async () => {
    const zipFetch = vi.fn<(input?: unknown) => Promise<Response>>(
      async () => archiveResponse(),
    );
    await expect(
      getPublicMenu({
        folderId: "",
        zipFileId,
        fileId: "",
        apiKey: "",
        fetch: zipFetch as unknown as typeof fetch,
        allowMockFallback: false,
      }),
    ).resolves.toEqual(mockMenu);
    expect(
      new URL(String(zipFetch.mock.calls[0]![0])).origin,
    ).toBe("https://drive.usercontent.google.com");

    clearPublicMenuMemoryCache();
    const jsonFetch = vi.fn(async () => Response.json(mockMenu));
    await expect(
      getPublicMenu({
        folderId: "",
        zipFileId: "",
        fileId: legacyFileId,
        apiKey: "restricted-key",
        fetch: jsonFetch as unknown as typeof fetch,
        allowMockFallback: false,
      }),
    ).resolves.toEqual(mockMenu);
  });

  it("falls back from an unavailable folder to the migration ZIP", async () => {
    const fetchSpy = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      return url.pathname === "/drive/v3/files"
        ? new Response("", { status: 503 })
        : archiveResponse();
    });

    await expect(
      getPublicMenu({
        folderId,
        zipFileId,
        fileId: "",
        apiKey: "restricted-key",
        fetch: fetchSpy as unknown as typeof fetch,
        allowMockFallback: false,
      }),
    ).resolves.toEqual(mockMenu);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("rejects arbitrary folder URLs before any outbound request", async () => {
    const fetchSpy = vi.fn();
    await expect(
      getPublicMenu({
        folderId: `https://attacker.example/drive/folders/${folderId}`,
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
        folderId: "",
        zipFileId: "",
        fileId: "",
        apiKey: "",
        allowMockFallback: true,
      }),
    ).resolves.toEqual(mockMenu);
  });
});
