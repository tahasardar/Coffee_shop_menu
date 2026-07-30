import { assertDriveFileId } from "@/lib/drive/file-id";

const LOCAL_IMAGE_PATTERN =
  /^\/images\/[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$/;
const CONTROL_CHARACTERS = /[\u0000-\u001F\u007F]/;
const PRIVATE_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "0.0.0.0",
  "127.0.0.1",
  "::1",
]);

export type PublicUrlProtocol = "http:" | "https:";

function isPrivateIpv4(hostname: string): boolean {
  const octets = hostname.split(".");
  if (octets.length !== 4 || octets.some((part) => !/^\d{1,3}$/.test(part))) {
    return false;
  }

  const values = octets.map(Number);
  if (values.some((part) => part > 255)) return true;

  return (
    values[0] === 10 ||
    values[0] === 127 ||
    values[0] === 0 ||
    (values[0] === 100 && values[1] >= 64 && values[1] <= 127) ||
    (values[0] === 169 && values[1] === 254) ||
    (values[0] === 172 && values[1] >= 16 && values[1] <= 31) ||
    (values[0] === 192 && values[1] === 0 && values[2] === 0) ||
    (values[0] === 192 && values[1] === 0 && values[2] === 2) ||
    (values[0] === 192 && values[1] === 168) ||
    (values[0] === 198 && (values[1] === 18 || values[1] === 19)) ||
    (values[0] === 198 && values[1] === 51 && values[2] === 100) ||
    (values[0] === 203 && values[1] === 0 && values[2] === 113) ||
    values[0] >= 224
  );
}

function isPrivateHostname(hostname: string): boolean {
  const normalized = hostname
    .toLowerCase()
    .replace(/\.$/, "")
    .replace(/^\[|\]$/g, "");
  const isPrivateIpv6 =
    normalized === "::" ||
    normalized === "::1" ||
    /^(?:fc|fd)[0-9a-f]{2}:/i.test(normalized) ||
    /^fe[89ab][0-9a-f]:/i.test(normalized) ||
    /^::ffff:(?:0*:)*?(?:7f|a|ac1|c0a8|a9fe)[0-9a-f:.]*$/i.test(
      normalized,
    );
  return (
    PRIVATE_HOSTNAMES.has(normalized) ||
    normalized.endsWith(".localhost") ||
    normalized.endsWith(".local") ||
    normalized.endsWith(".internal") ||
    isPrivateIpv4(normalized) ||
    isPrivateIpv6
  );
}

/**
 * Sanitizes a public, user-entered link. Credentials, non-web schemes, local
 * network targets and control characters are rejected.
 */
export function sanitizePublicUrl(
  input: unknown,
  allowedProtocols: readonly PublicUrlProtocol[] = ["https:", "http:"],
): string | undefined {
  if (typeof input !== "string") return undefined;

  const value = input.trim();
  if (
    value.length === 0 ||
    value.length > 2_048 ||
    CONTROL_CHARACTERS.test(value)
  ) {
    return undefined;
  }

  try {
    const url = new URL(value);
    if (!allowedProtocols.includes(url.protocol as PublicUrlProtocol)) {
      return undefined;
    }
    if (
      !url.hostname ||
      url.username ||
      url.password ||
      isPrivateHostname(url.hostname)
    ) {
      return undefined;
    }

    url.hash = "";
    return url.toString();
  } catch {
    return undefined;
  }
}

export function isSafePublicUrl(input: unknown): input is string {
  return sanitizePublicUrl(input) !== undefined;
}

/**
 * Local mock/demo artwork may only come from the checked-in /public/images
 * directory. Query strings, traversal, backslashes and encoded traversal are
 * intentionally rejected.
 */
export function isSafeLocalImagePath(value: unknown): value is string {
  if (typeof value !== "string" || !LOCAL_IMAGE_PATTERN.test(value)) {
    return false;
  }

  let decoded: string;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    return false;
  }

  return (
    !decoded.includes("..") &&
    !decoded.includes("\\") &&
    !decoded.includes("?") &&
    !decoded.includes("#") &&
    decoded.startsWith("/images/")
  );
}

export function isSafePrivateDriveAssetPath(
  value: unknown,
): value is string {
  if (typeof value !== "string") return false;
  const match = /^\/api\/drive\/assets\/([A-Za-z0-9_-]{20,128})$/.exec(
    value,
  );
  if (!match?.[1]) return false;

  try {
    assertDriveFileId(match[1]);
    return true;
  } catch {
    return false;
  }
}

export function buildGoogleDriveMediaUrl(
  fileId: string,
  apiKey?: string,
): URL {
  assertDriveFileId(fileId);
  const url = new URL(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
  );
  url.searchParams.set("alt", "media");
  if (apiKey) url.searchParams.set("key", apiKey);
  return url;
}

export const googleDriveFolderChildrenFields =
  "kind,incompleteSearch,nextPageToken,files(id,name,mimeType,size,md5Checksum,sha256Checksum,modifiedTime,version,parents,trashed,resourceKey)";

export function buildGoogleDriveFolderChildrenListUrl(
  folderId: string,
  apiKey: string,
): URL {
  assertDriveFileId(folderId);
  const normalizedKey = apiKey.trim();
  if (
    normalizedKey.length === 0 ||
    normalizedKey.length > 1_024 ||
    CONTROL_CHARACTERS.test(apiKey)
  ) {
    throw new TypeError("Google Drive API key is invalid.");
  }

  const url = new URL("https://www.googleapis.com/drive/v3/files");
  url.searchParams.set(
    "q",
    `'${folderId}' in parents and trashed = false`,
  );
  url.searchParams.set("spaces", "drive");
  url.searchParams.set("orderBy", "name");
  url.searchParams.set("pageSize", "100");
  url.searchParams.set("fields", googleDriveFolderChildrenFields);
  url.searchParams.set("key", normalizedKey);
  return url;
}

/**
 * Fixed-host fallback for a small, anyone-readable Drive download when a
 * standard API key is unavailable. Callers must reject redirects so this URL
 * cannot turn into an open redirect/SSRF primitive.
 */
export function buildGoogleDrivePublicDownloadUrl(fileId: string): URL {
  assertDriveFileId(fileId);
  const url = new URL("https://drive.usercontent.google.com/download");
  url.searchParams.set("id", fileId);
  url.searchParams.set("export", "download");
  url.searchParams.set("confirm", "t");
  return url;
}

export function buildGoogleDriveMetadataUrl(
  fileId: string,
  fields: readonly string[],
): URL {
  assertDriveFileId(fileId);
  const url = new URL(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
  );
  url.searchParams.set("fields", fields.join(","));
  return url;
}

export function safeExternalLinkProps(url: string): {
  href: string;
  rel: "noopener noreferrer";
  target: "_blank";
} | null {
  const href = sanitizePublicUrl(url);
  return href ? { href, rel: "noopener noreferrer", target: "_blank" } : null;
}
