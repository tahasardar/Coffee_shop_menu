const DRIVE_FILE_ID_PATTERN = /^[A-Za-z0-9_-]{20,128}$/;
const DRIVE_RESOURCE_KEY_PATTERN = /^[A-Za-z0-9_-]{1,256}$/;
const DRIVE_SHARE_HINT_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export interface DriveFolderReference {
  folderId: string;
  resourceKey?: string;
}

/**
 * Google Drive IDs are opaque base64url-like strings. Keeping the accepted
 * alphabet deliberately small prevents this value from becoming a URL/path
 * injection primitive when it is used by the public asset route.
 */
export function isDriveFileId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    DRIVE_FILE_ID_PATTERN.test(value) &&
    !value.includes("..")
  );
}

export function assertDriveFileId(
  value: unknown,
  fieldName = "Google Drive file ID",
): asserts value is string {
  if (!isDriveFileId(value)) {
    throw new TypeError(`${fieldName} is invalid.`);
  }
}

export function parseDriveFileId(value: unknown): string {
  assertDriveFileId(value);
  return value;
}

export function isDriveResourceKey(value: unknown): value is string {
  return (
    typeof value === "string" &&
    DRIVE_RESOURCE_KEY_PATTERN.test(value)
  );
}

export function buildGoogleDriveResourceKeyHeader(
  references: readonly {
    fileId: string;
    resourceKey?: string;
  }[],
): string | undefined {
  if (references.length > 16) {
    throw new TypeError("Too many Google Drive resource keys.");
  }

  const pairs = new Map<string, string>();
  for (const reference of references) {
    assertDriveFileId(reference.fileId);
    if (reference.resourceKey === undefined) continue;
    if (!isDriveResourceKey(reference.resourceKey)) {
      throw new TypeError("Google Drive resource key is invalid.");
    }
    const existing = pairs.get(reference.fileId);
    if (existing && existing !== reference.resourceKey) {
      throw new TypeError("Google Drive resource keys conflict.");
    }
    pairs.set(reference.fileId, reference.resourceKey);
  }

  if (pairs.size === 0) return undefined;
  return [...pairs]
    .map(([fileId, resourceKey]) => `${fileId}/${resourceKey}`)
    .join(",");
}

/**
 * Parses only the folder-share URL shape used by Google Drive. The optional
 * resource key is retained for Drive API headers; all other query parameters
 * and URL features are rejected.
 */
export function extractDriveFolderReference(
  value: unknown,
): DriveFolderReference | null {
  if (typeof value !== "string") return null;
  const candidate = value.trim();
  if (
    candidate.length === 0 ||
    candidate.length > 2_048 ||
    /[\u0000-\u001F\u007F]/.test(candidate)
  ) {
    return null;
  }
  if (isDriveFileId(candidate)) return { folderId: candidate };

  try {
    const url = new URL(candidate);
    if (
      url.protocol !== "https:" ||
      url.hostname !== "drive.google.com" ||
      url.port ||
      url.username ||
      url.password ||
      url.hash
    ) {
      return null;
    }

    const pathMatch =
      /^\/drive\/folders\/([A-Za-z0-9_-]{20,128})\/?$/.exec(
        url.pathname,
      );
    const folderId = pathMatch?.[1];
    if (!isDriveFileId(folderId)) return null;

    const allowedKeys = new Set(["resourcekey", "usp"]);
    for (const key of url.searchParams.keys()) {
      if (
        !allowedKeys.has(key) ||
        url.searchParams.getAll(key).length !== 1
      ) {
        return null;
      }
    }

    const shareHint = url.searchParams.get("usp");
    if (
      shareHint !== null &&
      !DRIVE_SHARE_HINT_PATTERN.test(shareHint)
    ) {
      return null;
    }
    const resourceKey = url.searchParams.get("resourcekey");
    if (resourceKey !== null && !isDriveResourceKey(resourceKey)) {
      return null;
    }

    return {
      folderId,
      ...(resourceKey ? { resourceKey } : {}),
    };
  } catch {
    return null;
  }
}

export function extractDriveFolderId(value: unknown): string | null {
  return extractDriveFolderReference(value)?.folderId ?? null;
}

/**
 * Accepts an opaque Drive ID or the public file-share URL formats emitted by
 * Google Drive. The URL itself is never fetched; callers use only the extracted
 * ID with a fixed Google host.
 */
export function extractDriveFileId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const candidate = value.trim();
  if (
    candidate.length === 0 ||
    candidate.length > 2_048 ||
    /[\u0000-\u001F\u007F]/.test(candidate)
  ) {
    return null;
  }
  if (isDriveFileId(candidate)) return candidate;

  try {
    const url = new URL(candidate);
    if (
      url.protocol !== "https:" ||
      url.hostname !== "drive.google.com" ||
      url.port ||
      url.username ||
      url.password ||
      url.hash
    ) {
      return null;
    }

    const filePath = /^\/file\/d\/([A-Za-z0-9_-]{20,128})(?:\/(?:view|preview|edit))?\/?$/.exec(
      url.pathname,
    );
    const queryId =
      url.pathname === "/open" || url.pathname === "/uc"
        ? url.searchParams.get("id")
        : null;
    const fileId = filePath?.[1] ?? queryId;
    return isDriveFileId(fileId) ? fileId : null;
  } catch {
    return null;
  }
}

/**
 * Builds only an application-owned relative URL. It cannot be used as an
 * arbitrary proxy because callers must supply a valid opaque Drive ID.
 */
export function publicAssetPath(fileId: string): string {
  assertDriveFileId(fileId);
  return `/api/public/assets/${encodeURIComponent(fileId)}`;
}

export const driveFileIdPattern = DRIVE_FILE_ID_PATTERN;
export const driveResourceKeyPattern = DRIVE_RESOURCE_KEY_PATTERN;
