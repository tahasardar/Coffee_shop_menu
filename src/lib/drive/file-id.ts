const DRIVE_FILE_ID_PATTERN = /^[A-Za-z0-9_-]{20,128}$/;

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

/**
 * Builds only an application-owned relative URL. It cannot be used as an
 * arbitrary proxy because callers must supply a valid opaque Drive ID.
 */
export function publicAssetPath(fileId: string): string {
  assertDriveFileId(fileId);
  return `/api/public/assets/${encodeURIComponent(fileId)}`;
}

export const driveFileIdPattern = DRIVE_FILE_ID_PATTERN;
