/** Server-only repository: it reads environment configuration. */

import { DriveError } from "@/lib/drive/errors";
import {
  buildGoogleDriveResourceKeyHeader,
  extractDriveFolderReference,
  extractDriveFileId,
  isDriveFileId,
  type DriveFolderReference,
} from "@/lib/drive/file-id";
import type {
  DriveAdapter,
  GoogleTokenProvider,
} from "@/lib/drive/types";
import {
  buildGoogleDriveFolderChildrenListUrl,
  buildGoogleDriveMediaUrl,
  buildGoogleDrivePublicDownloadUrl,
} from "@/lib/security/urls";
import {
  GoogleDriveRestAdapter,
} from "@/lib/server/drive/google-drive-adapter";
import {
  StaticGoogleTokenProvider,
} from "@/lib/server/drive/google-token-provider";

import { mockMenu } from "./mock-data";
import {
  MAX_PUBLIC_FOLDER_LIST_BYTES,
  MAX_PUBLIC_FOLDER_MANIFEST_BYTES,
  MAX_PUBLIC_FOLDER_MENU_BYTES,
  parsePublishedFolderMenu,
  selectPublishedFolderFiles,
  validateAdvisoryFolderManifest,
  type PublicFolderChild,
} from "./published-folder";
import {
  MAX_PUBLIC_MENU_ARCHIVE_BYTES,
  MAX_PUBLIC_MENU_BYTES,
  parsePublishedMenuArchive,
} from "./published-archive";
import { publicMenuSchema } from "./schemas";
import type { PublicMenu } from "./types";

const lastKnownMenus = new Map<string, PublicMenu>();
const parsedArchiveCache = new Map<
  string,
  { validator: string; menu: PublicMenu }
>();
const parsedFolderCache = new Map<
  string,
  { validator: string; menu: PublicMenu; sha256: string }
>();
const parsedFolderManifestCache = new Map<
  string,
  {
    validator: string;
    valid: boolean;
    retryAfter: number;
    resourceKeys: Map<string, string>;
  }
>();
const publishedAssetResourceKeysByFolder = new Map<
  string,
  Map<string, string>
>();

type NextFetchInit = RequestInit & {
  next?: { revalidate: number; tags: string[] };
};

export interface PublicMenuRepositoryOptions {
  /** Raw Drive folder ID or supported drive.google.com folder-share URL. */
  folderId?: string;
  /** Raw Drive ID or supported drive.google.com file-share URL. */
  zipFileId?: string;
  /** Compatibility source for the former standalone published-menu.json. */
  fileId?: string;
  apiKey?: string;
  fetch?: typeof fetch;
  allowMockFallback?: boolean;
  revalidateSeconds?: number;
}

function canUseMockFallback(explicit?: boolean): boolean {
  if (explicit !== undefined) return explicit;
  return process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test";
}

function fetchInit(
  accept: string,
  revalidateSeconds: number | undefined,
  headers: HeadersInit = {},
): NextFetchInit {
  return {
    headers: { accept, ...Object.fromEntries(new Headers(headers)) },
    redirect: "error",
    next: {
      revalidate: Math.max(1, revalidateSeconds ?? 60),
      tags: ["published-menu"],
    },
  };
}

function responseError(response: Response): DriveError {
  return new DriveError(
    response.status === 404 ? "not_found" : "invalid_response",
    {
      status: response.status,
      retryable: response.status === 429 || response.status >= 500,
    },
  );
}

async function readBoundedResponse(
  response: Response,
  maximumBytes: number,
  tooLargeMessage: string,
): Promise<Uint8Array> {
  const contentLength = response.headers.get("content-length");
  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) {
      await response.body?.cancel();
      throw new DriveError("invalid_response", {
        message: "Google Drive returned an invalid content length.",
      });
    }
    if (Number(contentLength) > maximumBytes) {
      await response.body?.cancel();
      throw new DriveError("invalid_response", {
        message: tooLargeMessage,
      });
    }
  }

  if (!response.body) {
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > maximumBytes) {
      throw new DriveError("invalid_response", { message: tooLargeMessage });
    }
    return bytes;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maximumBytes) {
        await reader.cancel();
        throw new DriveError("invalid_response", {
          message: tooLargeMessage,
        });
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

function cacheValidator(response: Response): string | null {
  const value =
    response.headers.get("etag") ?? response.headers.get("x-goog-hash");
  return value && value.length <= 1_024 ? value : null;
}

function resourceKeyHeaders(
  references: readonly {
    fileId: string;
    resourceKey?: string;
  }[],
): HeadersInit {
  const value = buildGoogleDriveResourceKeyHeader(references);
  return value ? { "x-goog-drive-resource-keys": value } : {};
}

function decodeJsonBytes(bytes: Uint8Array, name: string): unknown {
  try {
    return JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    ) as unknown;
  } catch (error) {
    throw new DriveError("invalid_response", {
      message: `${name} is not valid UTF-8 JSON.`,
      cause: error,
    });
  }
}

function isJsonResponse(response: Response): boolean {
  return (
    response.headers
      .get("content-type")
      ?.split(";")[0]
      ?.trim()
      .toLowerCase() === "application/json"
  );
}

function folderFileValidator(file: PublicFolderChild): string {
  const checksum = file.sha256Checksum
    ? `sha256:${file.sha256Checksum}`
    : file.md5Checksum
      ? `md5:${file.md5Checksum}`
      : `modified:${file.modifiedTime}`;
  return `id:${file.id}:version:${file.version}:size:${file.size ?? ""}:resource:${file.resourceKey ?? ""}:${checksum}`;
}

async function validateFolderManifestBestEffort({
  folder,
  manifestFile,
  menu,
  menuFile,
  menuSha256,
  apiKey,
  fetchImplementation,
  revalidateSeconds,
}: {
  folder: DriveFolderReference;
  manifestFile: PublicFolderChild;
  menu: PublicMenu;
  menuFile: PublicFolderChild;
  menuSha256: string;
  apiKey: string;
  fetchImplementation: typeof fetch;
  revalidateSeconds?: number;
}): Promise<void> {
  const key = `folder:${folder.folderId}`;
  const validator = folderFileValidator(manifestFile);
  const cached = parsedFolderManifestCache.get(key);
  if (
    cached?.validator === validator &&
    (cached.valid || Date.now() < cached.retryAfter)
  ) {
    publishedAssetResourceKeysByFolder.set(
      folder.folderId,
      new Map(cached.resourceKeys),
    );
    return;
  }

  try {
    const response = await fetchImplementation(
      buildGoogleDriveMediaUrl(manifestFile.id, apiKey),
      fetchInit(
        "application/json",
        revalidateSeconds,
        resourceKeyHeaders([
          {
            fileId: folder.folderId,
            resourceKey: folder.resourceKey,
          },
          {
            fileId: manifestFile.id,
            resourceKey: manifestFile.resourceKey,
          },
        ]),
      ),
    );
    if (!response.ok || !isJsonResponse(response)) {
      await response.body?.cancel();
      throw new Error("The published menu manifest is unavailable.");
    }
    const bytes = await readBoundedResponse(
      response,
      MAX_PUBLIC_FOLDER_MANIFEST_BYTES,
      "The published menu manifest is too large.",
    );
    const manifest = validateAdvisoryFolderManifest(bytes, {
      menu,
      menuFile,
      menuSha256,
    });
    const resourceKeys = new Map<string, string>();
    if (manifest) {
      for (const file of manifest.files.slice(1)) {
        if (file.resourceKey) {
          resourceKeys.set(file.fileId, file.resourceKey);
        }
      }
    }
    parsedFolderManifestCache.set(key, {
      validator,
      valid: manifest !== null,
      retryAfter: manifest ? Number.POSITIVE_INFINITY : Date.now() + 60_000,
      resourceKeys,
    });
    publishedAssetResourceKeysByFolder.set(
      folder.folderId,
      new Map(resourceKeys),
    );
  } catch {
    // The JSON update is the canonical commit. Manifest synchronization is
    // advisory and must never make a valid published menu unavailable.
    parsedFolderManifestCache.set(key, {
      validator,
      valid: false,
      retryAfter: Date.now() + 60_000,
      resourceKeys: new Map(),
    });
    publishedAssetResourceKeysByFolder.set(folder.folderId, new Map());
  }
}

async function loadPublishedFolder({
  folder,
  apiKey,
  fetchImplementation,
  revalidateSeconds,
}: {
  folder: DriveFolderReference;
  apiKey: string;
  fetchImplementation: typeof fetch;
  revalidateSeconds?: number;
}): Promise<PublicMenu> {
  const key = `folder:${folder.folderId}`;
  const listingResponse = await fetchImplementation(
    buildGoogleDriveFolderChildrenListUrl(folder.folderId, apiKey),
    fetchInit(
      "application/json",
      revalidateSeconds,
      resourceKeyHeaders([
        {
          fileId: folder.folderId,
          resourceKey: folder.resourceKey,
        },
      ]),
    ),
  );
  if (!listingResponse.ok) throw responseError(listingResponse);
  if (!isJsonResponse(listingResponse)) {
    await listingResponse.body?.cancel();
    throw new DriveError("invalid_response", {
      message: "Google Drive returned an invalid folder listing.",
    });
  }

  const listingBytes = await readBoundedResponse(
    listingResponse,
    MAX_PUBLIC_FOLDER_LIST_BYTES,
    "The published Drive folder listing is too large.",
  );
  let selection: ReturnType<typeof selectPublishedFolderFiles>;
  try {
    selection = selectPublishedFolderFiles(
      decodeJsonBytes(listingBytes, "The published Drive folder listing"),
      folder.folderId,
    );
  } catch (error) {
    throw new DriveError("invalid_response", {
      message: "The published Drive folder is invalid.",
      cause: error,
    });
  }

  const metadataValidator = folderFileValidator(selection.menuFile);
  const cached = parsedFolderCache.get(key);
  if (cached?.validator === metadataValidator) {
    lastKnownMenus.set(key, cached.menu);
    if (selection.manifestFile) {
      await validateFolderManifestBestEffort({
        folder,
        manifestFile: selection.manifestFile,
        menu: cached.menu,
        menuFile: selection.menuFile,
        menuSha256: cached.sha256,
        apiKey,
        fetchImplementation,
        revalidateSeconds,
      });
    } else {
      publishedAssetResourceKeysByFolder.set(folder.folderId, new Map());
    }
    return cached.menu;
  }

  const menuResponse = await fetchImplementation(
    buildGoogleDriveMediaUrl(selection.menuFile.id, apiKey),
    fetchInit(
      "application/json",
      revalidateSeconds,
      resourceKeyHeaders([
        {
          fileId: folder.folderId,
          resourceKey: folder.resourceKey,
        },
        {
          fileId: selection.menuFile.id,
          resourceKey: selection.menuFile.resourceKey,
        },
      ]),
    ),
  );
  if (!menuResponse.ok) throw responseError(menuResponse);
  if (!isJsonResponse(menuResponse)) {
    await menuResponse.body?.cancel();
    throw new DriveError("invalid_response", {
      message: "The published menu file is not JSON.",
    });
  }

  const menuBytes = await readBoundedResponse(
    menuResponse,
    MAX_PUBLIC_FOLDER_MENU_BYTES,
    "The published menu file is too large.",
  );
  let parsed;
  try {
    parsed = parsePublishedFolderMenu(menuBytes, selection.menuFile);
  } catch (error) {
    throw new DriveError("invalid_response", {
      message: "The published menu file is invalid.",
      cause: error,
    });
  }

  lastKnownMenus.set(key, parsed.menu);
  parsedFolderCache.set(key, {
    validator: metadataValidator,
    menu: parsed.menu,
    sha256: parsed.sha256,
  });

  if (selection.manifestFile) {
    await validateFolderManifestBestEffort({
      folder,
      manifestFile: selection.manifestFile,
      menu: parsed.menu,
      menuFile: selection.menuFile,
      menuSha256: parsed.sha256,
      apiKey,
      fetchImplementation,
      revalidateSeconds,
    });
  }
  if (!selection.manifestFile) {
    publishedAssetResourceKeysByFolder.set(folder.folderId, new Map());
  }

  return parsed.menu;
}

async function loadPublishedArchive({
  fileId,
  apiKey,
  fetchImplementation,
  revalidateSeconds,
}: {
  fileId: string;
  apiKey?: string;
  fetchImplementation: typeof fetch;
  revalidateSeconds?: number;
}): Promise<PublicMenu> {
  const key = `zip:${fileId}`;
  const url = apiKey
    ? buildGoogleDriveMediaUrl(fileId, apiKey)
    : buildGoogleDrivePublicDownloadUrl(fileId);
  const response = await fetchImplementation(
    url,
    fetchInit("application/zip, application/octet-stream", revalidateSeconds),
  );
  if (!response.ok) throw responseError(response);
  if (response.headers.get("content-type")?.toLowerCase().includes("text/html")) {
    throw new DriveError("invalid_response", {
      message:
        "The public Drive ZIP returned an HTML page instead of an archive.",
    });
  }

  const validator = cacheValidator(response);
  const cached = parsedArchiveCache.get(key);
  if (validator && cached?.validator === validator) {
    await response.body?.cancel();
    lastKnownMenus.set(key, cached.menu);
    return cached.menu;
  }

  const bytes = await readBoundedResponse(
    response,
    MAX_PUBLIC_MENU_ARCHIVE_BYTES,
    "The published menu archive is too large.",
  );
  let menu: PublicMenu;
  try {
    menu = parsePublishedMenuArchive(bytes).menu;
  } catch (error) {
    throw new DriveError("invalid_response", {
      message: "The published menu archive is invalid.",
      cause: error,
    });
  }

  lastKnownMenus.set(key, menu);
  if (validator) parsedArchiveCache.set(key, { validator, menu });
  return menu;
}

async function loadLegacyPublishedJson({
  fileId,
  apiKey,
  fetchImplementation,
  revalidateSeconds,
}: {
  fileId: string;
  apiKey: string;
  fetchImplementation: typeof fetch;
  revalidateSeconds?: number;
}): Promise<PublicMenu> {
  const key = `json:${fileId}`;
  const response = await fetchImplementation(
    buildGoogleDriveMediaUrl(fileId, apiKey),
    fetchInit("application/json", revalidateSeconds),
  );
  if (!response.ok) throw responseError(response);

  const bytes = await readBoundedResponse(
    response,
    MAX_PUBLIC_MENU_BYTES,
    "The published menu file is too large.",
  );
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const menu = publicMenuSchema.parse(JSON.parse(text) as unknown);
    lastKnownMenus.set(key, menu);
    return menu;
  } catch (error) {
    throw new DriveError("invalid_response", { cause: error });
  }
}

function asDriveError(error: unknown): DriveError {
  return error instanceof DriveError
    ? error
    : new DriveError("invalid_response", { cause: error });
}

/**
 * Reads the canonical public Drive folder without administrator OAuth. The
 * former ZIP and standalone JSON sources remain migration-only fallbacks.
 */
export async function getPublicMenu(
  options: PublicMenuRepositoryOptions = {},
): Promise<PublicMenu> {
  const folderSource =
    options.folderId ?? process.env.DATA_DRIVE_LINK?.trim();
  const zipSource =
    options.zipFileId ??
    process.env.GOOGLE_DRIVE_PUBLISHED_MENU_ZIP_FILE_ID?.trim();
  const legacyFileId =
    options.fileId ??
    process.env.GOOGLE_DRIVE_PUBLISHED_MENU_FILE_ID?.trim();
  const apiKey =
    options.apiKey ?? process.env.GOOGLE_DRIVE_PUBLIC_API_KEY?.trim();
  const allowMock = canUseMockFallback(options.allowMockFallback);
  const fetchImplementation = options.fetch ?? fetch;

  let folderFailure: DriveError | undefined;
  if (folderSource) {
    const folder = extractDriveFolderReference(folderSource);
    if (!folder) {
      throw new DriveError("configuration", {
        message:
          "DATA_DRIVE_LINK must be a Drive folder ID or supported drive.google.com folder-share URL.",
      });
    }

    const key = `folder:${folder.folderId}`;
    if (!apiKey) {
      folderFailure = new DriveError("configuration", {
        message:
          "GOOGLE_DRIVE_PUBLIC_API_KEY is required to list DATA_DRIVE_LINK.",
      });
    } else {
      try {
        return await loadPublishedFolder({
          folder,
          apiKey,
          fetchImplementation,
          revalidateSeconds: options.revalidateSeconds,
        });
      } catch (error) {
        const lastKnown = lastKnownMenus.get(key);
        if (lastKnown) return lastKnown;
        folderFailure = asDriveError(error);
      }
    }
  }

  let zipFailure: DriveError | undefined;
  if (zipSource) {
    const zipFileId = extractDriveFileId(zipSource);
    if (!zipFileId) {
      throw new DriveError("configuration", {
        message:
          "GOOGLE_DRIVE_PUBLISHED_MENU_ZIP_FILE_ID must be a Drive file ID or supported drive.google.com file-share URL.",
      });
    }
    const key = `zip:${zipFileId}`;
    try {
      return await loadPublishedArchive({
        fileId: zipFileId,
        apiKey,
        fetchImplementation,
        revalidateSeconds: options.revalidateSeconds,
      });
    } catch (error) {
      const lastKnown = lastKnownMenus.get(key);
      if (lastKnown) return lastKnown;
      zipFailure = asDriveError(error);
    }
  }

  if (legacyFileId) {
    if (!isDriveFileId(legacyFileId)) {
      throw new DriveError("configuration", {
        message: "GOOGLE_DRIVE_PUBLISHED_MENU_FILE_ID is invalid.",
      });
    }
    if (apiKey) {
      const key = `json:${legacyFileId}`;
      try {
        return await loadLegacyPublishedJson({
          fileId: legacyFileId,
          apiKey,
          fetchImplementation,
          revalidateSeconds: options.revalidateSeconds,
        });
      } catch (error) {
        const lastKnown = lastKnownMenus.get(key);
        if (lastKnown) return lastKnown;
        if (allowMock) return mockMenu;
        throw asDriveError(error);
      }
    }
    if (!zipSource) {
      if (allowMock) return mockMenu;
      throw new DriveError("configuration", {
        message:
          "GOOGLE_DRIVE_PUBLIC_API_KEY is required for the legacy published menu JSON.",
      });
    }
  }

  if (allowMock) return mockMenu;
  if (folderFailure) throw folderFailure;
  if (zipFailure) throw zipFailure;
  throw new DriveError("configuration", {
    message:
      "Configure DATA_DRIVE_LINK, or a legacy published ZIP/JSON source during migration.",
  });
}

export function getDriveAdapter(
  accessTokenOrProvider: string | GoogleTokenProvider,
  options: Omit<
    ConstructorParameters<typeof GoogleDriveRestAdapter>[0],
    "tokenProvider"
  > = {},
): DriveAdapter {
  const tokenProvider =
    typeof accessTokenOrProvider === "string"
      ? new StaticGoogleTokenProvider(accessTokenOrProvider)
      : accessTokenOrProvider;
  return new GoogleDriveRestAdapter({ ...options, tokenProvider });
}

export function getPublicAssetResourceKey(
  fileId: string,
  folderSource = process.env.DATA_DRIVE_LINK?.trim(),
): string | undefined {
  if (!isDriveFileId(fileId) || !folderSource) return undefined;
  const folder = extractDriveFolderReference(folderSource);
  return folder
    ? publishedAssetResourceKeysByFolder
        .get(folder.folderId)
        ?.get(fileId)
    : undefined;
}

export function clearPublicMenuMemoryCache(): void {
  lastKnownMenus.clear();
  parsedArchiveCache.clear();
  parsedFolderCache.clear();
  parsedFolderManifestCache.clear();
  publishedAssetResourceKeysByFolder.clear();
}
