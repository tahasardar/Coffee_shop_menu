/** Server-only: never import this module from a Client Component. */

import { DriveError } from "@/lib/drive/errors";
import { assertDriveFileId } from "@/lib/drive/file-id";
import {
  DRIVE_FOLDER_MIME_TYPE,
  DRIVE_JSON_MIME_TYPE,
  type CreateDriveFolderInput,
  type CreateDriveJsonInput,
  type DriveAdapter,
  type DriveDownload,
  type DriveFileMetadata,
  type DrivePermission,
  type FindDriveChildInput,
  type GoogleTokenProvider,
  type MoveDriveFileInput,
  type UpdateDriveJsonOptions,
  type UploadDriveFileInput,
} from "@/lib/drive/types";

const DRIVE_API = "https://www.googleapis.com/drive/v3";
const DRIVE_UPLOAD_API = "https://www.googleapis.com/upload/drive/v3";
const TRANSIENT_STATUSES = new Set([429, 500, 502, 503, 504]);
const FILE_FIELDS = [
  "id",
  "name",
  "mimeType",
  "parents",
  "appProperties",
  "ownedByMe",
  "resourceKey",
  "trashed",
  "version",
  "headRevisionId",
  "createdTime",
  "modifiedTime",
  "size",
  "md5Checksum",
].join(",");

interface DriveFilePayload {
  id?: unknown;
  name?: unknown;
  mimeType?: unknown;
  parents?: unknown;
  appProperties?: unknown;
  ownedByMe?: unknown;
  resourceKey?: unknown;
  trashed?: unknown;
  version?: unknown;
  headRevisionId?: unknown;
  createdTime?: unknown;
  modifiedTime?: unknown;
  size?: unknown;
  md5Checksum?: unknown;
}

export interface GoogleDriveRestAdapterOptions {
  tokenProvider: GoogleTokenProvider;
  fetch?: typeof fetch;
  sleep?: (milliseconds: number) => Promise<void>;
  random?: () => number;
  maxAttempts?: number;
}

function defaultSleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function queryLiteral(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

function readStringRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, string] =>
        typeof entry[1] === "string",
    ),
  );
}

function metadataFromPayload(
  payload: DriveFilePayload,
  etag?: string | null,
): DriveFileMetadata {
  if (
    typeof payload.id !== "string" ||
    typeof payload.name !== "string" ||
    typeof payload.mimeType !== "string"
  ) {
    throw new DriveError("invalid_response");
  }
  assertDriveFileId(payload.id, "Google Drive response file ID");

  return {
    id: payload.id,
    name: payload.name,
    mimeType: payload.mimeType,
    parents: Array.isArray(payload.parents)
      ? payload.parents.filter(
          (parent): parent is string => typeof parent === "string",
        )
      : [],
    appProperties: readStringRecord(payload.appProperties),
    ...(typeof payload.ownedByMe === "boolean"
      ? { ownedByMe: payload.ownedByMe }
      : {}),
    ...(typeof payload.resourceKey === "string"
      ? { resourceKey: payload.resourceKey }
      : {}),
    ...(typeof payload.trashed === "boolean"
      ? { trashed: payload.trashed }
      : {}),
    ...(typeof payload.version === "string"
      ? { version: payload.version }
      : {}),
    ...(typeof payload.headRevisionId === "string"
      ? { headRevisionId: payload.headRevisionId }
      : {}),
    ...(typeof payload.createdTime === "string"
      ? { createdTime: payload.createdTime }
      : {}),
    ...(typeof payload.modifiedTime === "string"
      ? { modifiedTime: payload.modifiedTime }
      : {}),
    ...(typeof payload.size === "string" &&
    Number.isSafeInteger(Number(payload.size))
      ? { size: Number(payload.size) }
      : {}),
    ...(typeof payload.md5Checksum === "string"
      ? { md5Checksum: payload.md5Checksum }
      : {}),
    ...(etag ? { etag } : {}),
  };
}

function concatBytes(parts: readonly Uint8Array[]): Uint8Array {
  const size = parts.reduce((total, part) => total + part.byteLength, 0);
  const result = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.byteLength;
  }
  return result;
}

function multipartBody(
  metadata: object,
  contentType: string,
  bytes: Uint8Array,
  boundary: string,
): Uint8Array {
  const encoder = new TextEncoder();
  return concatBytes([
    encoder.encode(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n`,
    ),
    encoder.encode(
      `--${boundary}\r\nContent-Type: ${contentType}\r\n\r\n`,
    ),
    bytes,
    encoder.encode(`\r\n--${boundary}--`),
  ]);
}

async function safeErrorReasons(response: Response): Promise<string[]> {
  try {
    const payload = (await response.clone().json()) as {
      error?: { errors?: Array<{ reason?: unknown }> };
    };
    return (payload.error?.errors ?? [])
      .map((error) => error.reason)
      .filter((reason): reason is string => typeof reason === "string");
  } catch {
    return [];
  }
}

async function driveErrorFromResponse(
  response: Response,
): Promise<DriveError> {
  const reasons = await safeErrorReasons(response);
  if (
    reasons.some((reason) =>
      ["storageQuotaExceeded", "teamDriveFileLimitExceeded"].includes(
        reason,
      ),
    )
  ) {
    return new DriveError("quota_exceeded", {
      status: response.status,
    });
  }

  if (response.status === 401) {
    return new DriveError("unauthorized", { status: 401 });
  }
  if (response.status === 403) {
    const rateLimited = reasons.some((reason) =>
      [
        "rateLimitExceeded",
        "userRateLimitExceeded",
        "dailyLimitExceeded",
      ].includes(reason),
    );
    return new DriveError(rateLimited ? "rate_limited" : "forbidden", {
      status: 403,
      retryable: rateLimited,
    });
  }
  if (response.status === 404) {
    return new DriveError("not_found", { status: 404 });
  }
  if (response.status === 409 || response.status === 412) {
    return new DriveError("conflict", { status: response.status });
  }
  if (TRANSIENT_STATUSES.has(response.status)) {
    return new DriveError("rate_limited", {
      status: response.status,
      retryable: true,
    });
  }
  return new DriveError("invalid_response", {
    status: response.status,
  });
}

export class GoogleDriveRestAdapter implements DriveAdapter {
  private readonly fetchImplementation: typeof fetch;
  private readonly sleep: (milliseconds: number) => Promise<void>;
  private readonly random: () => number;
  private readonly maxAttempts: number;

  constructor(private readonly options: GoogleDriveRestAdapterOptions) {
    this.fetchImplementation = options.fetch ?? fetch;
    this.sleep = options.sleep ?? defaultSleep;
    this.random = options.random ?? Math.random;
    this.maxAttempts = Math.max(1, options.maxAttempts ?? 4);
  }

  private async request(
    url: URL | string,
    init: RequestInit = {},
  ): Promise<Response> {
    let refreshedAfterUnauthorized = false;
    let forceRefreshNext = false;
    let lastError: DriveError | undefined;

    for (let attempt = 0; attempt < this.maxAttempts; attempt += 1) {
      let accessToken: string;
      try {
        accessToken = await this.options.tokenProvider.getAccessToken({
          forceRefresh: forceRefreshNext,
        });
      } catch (error) {
        if (
          error instanceof DriveError &&
          error.retryable &&
          attempt + 1 < this.maxAttempts
        ) {
          await this.backoff(attempt);
          continue;
        }
        throw error;
      }
      forceRefreshNext = false;
      let response: Response;

      try {
        response = await this.fetchImplementation(url, {
          ...init,
          headers: {
            ...Object.fromEntries(new Headers(init.headers).entries()),
            authorization: `Bearer ${accessToken}`,
          },
          cache: "no-store",
        });
      } catch (cause) {
        lastError = new DriveError("network", {
          cause,
          retryable: true,
        });
        if (attempt + 1 >= this.maxAttempts) throw lastError;
        await this.backoff(attempt);
        continue;
      }

      if (response.ok) return response;

      if (response.status === 401 && !refreshedAfterUnauthorized) {
        refreshedAfterUnauthorized = true;
        forceRefreshNext = true;
        continue;
      }

      lastError = await driveErrorFromResponse(response);
      if (!lastError.retryable || attempt + 1 >= this.maxAttempts) {
        throw lastError;
      }
      await this.backoff(attempt, response.headers.get("retry-after"));
    }

    throw lastError ?? new DriveError("invalid_response");
  }

  private async backoff(
    attempt: number,
    retryAfter: string | null = null,
  ): Promise<void> {
    const retrySeconds = retryAfter ? Number(retryAfter) : Number.NaN;
    const fromHeader = Number.isFinite(retrySeconds)
      ? Math.max(0, Math.min(30_000, retrySeconds * 1_000))
      : undefined;
    const exponential = Math.min(8_000, 250 * 2 ** attempt);
    const jitter = Math.floor(exponential * 0.25 * this.random());
    await this.sleep(fromHeader ?? exponential + jitter);
  }

  private async json<T>(response: Response): Promise<T> {
    try {
      return (await response.json()) as T;
    } catch (cause) {
      throw new DriveError("invalid_response", { cause });
    }
  }

  async findChild(
    input: FindDriveChildInput,
  ): Promise<DriveFileMetadata | null> {
    if (input.parentId) {
      assertDriveFileId(input.parentId, "Drive parent ID");
    }
    if (
      !input.name.trim() ||
      input.name.length > 255 ||
      /[\u0000-\u001F\u007F]/.test(input.name)
    ) {
      throw new TypeError("Drive file name is invalid.");
    }

    const clauses = [
      `'${queryLiteral(input.parentId ?? "root")}' in parents`,
      `name = '${queryLiteral(input.name)}'`,
      "trashed = false",
    ];
    if (input.mimeType) {
      clauses.push(`mimeType = '${queryLiteral(input.mimeType)}'`);
    }
    for (const [key, value] of Object.entries(
      input.appProperties ?? {},
    )) {
      clauses.push(
        `appProperties has { key='${queryLiteral(key)}' and value='${queryLiteral(value)}' }`,
      );
    }

    const url = new URL(`${DRIVE_API}/files`);
    url.searchParams.set("q", clauses.join(" and "));
    url.searchParams.set("spaces", "drive");
    url.searchParams.set("pageSize", "2");
    url.searchParams.set("fields", `files(${FILE_FIELDS})`);
    const response = await this.request(url);
    const payload = await this.json<{ files?: DriveFilePayload[] }>(
      response,
    );
    const files = payload.files ?? [];
    return files[0]
      ? metadataFromPayload(files[0], response.headers.get("etag"))
      : null;
  }

  async getFile(fileId: string): Promise<DriveFileMetadata> {
    assertDriveFileId(fileId);
    const url = new URL(`${DRIVE_API}/files/${encodeURIComponent(fileId)}`);
    url.searchParams.set("fields", FILE_FIELDS);
    const response = await this.request(url);
    return metadataFromPayload(
      await this.json<DriveFilePayload>(response),
      response.headers.get("etag"),
    );
  }

  async listChildren(parentId: string): Promise<DriveFileMetadata[]> {
    assertDriveFileId(parentId, "Drive parent ID");
    const children: DriveFileMetadata[] = [];
    let pageToken: string | undefined;

    do {
      const url = new URL(`${DRIVE_API}/files`);
      url.searchParams.set(
        "q",
        `'${queryLiteral(parentId)}' in parents and trashed = false`,
      );
      url.searchParams.set("spaces", "drive");
      url.searchParams.set("pageSize", "1000");
      url.searchParams.set(
        "fields",
        `nextPageToken, files(${FILE_FIELDS})`,
      );
      if (pageToken) url.searchParams.set("pageToken", pageToken);

      const response = await this.request(url);
      const payload = await this.json<{
        files?: DriveFilePayload[];
        nextPageToken?: unknown;
      }>(response);
      for (const file of payload.files ?? []) {
        children.push(metadataFromPayload(file, null));
      }
      pageToken =
        typeof payload.nextPageToken === "string"
          ? payload.nextPageToken
          : undefined;
    } while (pageToken);

    return children;
  }

  async downloadFile(fileId: string): Promise<DriveDownload> {
    assertDriveFileId(fileId);
    const url = new URL(`${DRIVE_API}/files/${encodeURIComponent(fileId)}`);
    url.searchParams.set("alt", "media");
    const response = await this.request(url);
    return {
      bytes: new Uint8Array(await response.arrayBuffer()),
      contentType:
        response.headers.get("content-type") ?? "application/octet-stream",
      etag: response.headers.get("etag") ?? undefined,
    };
  }

  async downloadJson(fileId: string): Promise<unknown> {
    const download = await this.downloadFile(fileId);
    try {
      return JSON.parse(new TextDecoder().decode(download.bytes)) as unknown;
    } catch (cause) {
      throw new DriveError("invalid_response", { cause });
    }
  }

  async createFolder(
    input: CreateDriveFolderInput,
  ): Promise<DriveFileMetadata> {
    if (input.parentId) assertDriveFileId(input.parentId, "Drive parent ID");
    const url = new URL(`${DRIVE_API}/files`);
    url.searchParams.set("fields", FILE_FIELDS);
    const response = await this.request(url, {
      method: "POST",
      headers: { "content-type": "application/json; charset=UTF-8" },
      body: JSON.stringify({
        name: input.name,
        mimeType: DRIVE_FOLDER_MIME_TYPE,
        ...(input.parentId ? { parents: [input.parentId] } : {}),
        appProperties: input.appProperties ?? {},
      }),
    });
    return metadataFromPayload(
      await this.json<DriveFilePayload>(response),
      response.headers.get("etag"),
    );
  }

  private async createMultipart(
    metadata: object,
    mimeType: string,
    bytes: Uint8Array,
  ): Promise<DriveFileMetadata> {
    const boundary = `cafe_menu_${crypto.randomUUID().replace(/-/g, "")}`;
    const url = new URL(`${DRIVE_UPLOAD_API}/files`);
    url.searchParams.set("uploadType", "multipart");
    url.searchParams.set("fields", FILE_FIELDS);
    const encodedBody = multipartBody(
      metadata,
      mimeType,
      bytes,
      boundary,
    );
    const requestBody = new ArrayBuffer(encodedBody.byteLength);
    new Uint8Array(requestBody).set(encodedBody);
    const response = await this.request(url, {
      method: "POST",
      headers: {
        "content-type": `multipart/related; boundary=${boundary}`,
      },
      body: requestBody,
    });
    return metadataFromPayload(
      await this.json<DriveFilePayload>(response),
      response.headers.get("etag"),
    );
  }

  async createJsonFile(
    input: CreateDriveJsonInput,
  ): Promise<DriveFileMetadata> {
    assertDriveFileId(input.parentId, "Drive parent ID");
    return this.createMultipart(
      {
        name: input.name,
        parents: [input.parentId],
        mimeType: DRIVE_JSON_MIME_TYPE,
        appProperties: input.appProperties ?? {},
      },
      DRIVE_JSON_MIME_TYPE,
      new TextEncoder().encode(JSON.stringify(input.value, null, 2)),
    );
  }

  async updateJsonFile(
    fileId: string,
    value: unknown,
    options: UpdateDriveJsonOptions = {},
  ): Promise<DriveFileMetadata> {
    assertDriveFileId(fileId);
    const url = new URL(
      `${DRIVE_UPLOAD_API}/files/${encodeURIComponent(fileId)}`,
    );
    url.searchParams.set("uploadType", "media");
    url.searchParams.set("fields", FILE_FIELDS);
    const response = await this.request(url, {
      method: "PATCH",
      headers: {
        "content-type": "application/json; charset=UTF-8",
        ...(options.expectedEtag
          ? { "if-match": options.expectedEtag }
          : {}),
      },
      body: JSON.stringify(value, null, 2),
    });
    return metadataFromPayload(
      await this.json<DriveFilePayload>(response),
      response.headers.get("etag"),
    );
  }

  async updateFile(
    fileId: string,
    bytes: Uint8Array,
    mimeType: string,
    options: UpdateDriveJsonOptions = {},
  ): Promise<DriveFileMetadata> {
    assertDriveFileId(fileId);
    const url = new URL(
      `${DRIVE_UPLOAD_API}/files/${encodeURIComponent(fileId)}`,
    );
    url.searchParams.set("uploadType", "media");
    url.searchParams.set("fields", FILE_FIELDS);
    const requestBody = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(requestBody).set(bytes);
    const response = await this.request(url, {
      method: "PATCH",
      headers: {
        "content-type": mimeType,
        ...(options.expectedEtag
          ? { "if-match": options.expectedEtag }
          : {}),
      },
      body: requestBody,
    });
    return metadataFromPayload(
      await this.json<DriveFilePayload>(response),
      response.headers.get("etag"),
    );
  }

  async moveFile(
    fileId: string,
    input: MoveDriveFileInput,
  ): Promise<DriveFileMetadata> {
    assertDriveFileId(fileId);
    assertDriveFileId(input.addParentId, "Drive destination folder ID");
    for (const parentId of input.removeParentIds) {
      assertDriveFileId(parentId, "Drive source folder ID");
    }
    const url = new URL(
      `${DRIVE_API}/files/${encodeURIComponent(fileId)}`,
    );
    url.searchParams.set("fields", FILE_FIELDS);
    url.searchParams.set("addParents", input.addParentId);
    if (input.removeParentIds.length > 0) {
      url.searchParams.set(
        "removeParents",
        input.removeParentIds.join(","),
      );
    }
    const response = await this.request(url, {
      method: "PATCH",
      headers: {
        "content-type": "application/json; charset=UTF-8",
        ...(input.expectedEtag
          ? { "if-match": input.expectedEtag }
          : {}),
      },
      body: "{}",
    });
    return metadataFromPayload(
      await this.json<DriveFilePayload>(response),
      response.headers.get("etag"),
    );
  }

  async trashFile(
    fileId: string,
    options: UpdateDriveJsonOptions = {},
  ): Promise<DriveFileMetadata> {
    assertDriveFileId(fileId);
    const url = new URL(
      `${DRIVE_API}/files/${encodeURIComponent(fileId)}`,
    );
    url.searchParams.set("fields", FILE_FIELDS);
    const response = await this.request(url, {
      method: "PATCH",
      headers: {
        "content-type": "application/json; charset=UTF-8",
        ...(options.expectedEtag
          ? { "if-match": options.expectedEtag }
          : {}),
      },
      body: JSON.stringify({ trashed: true }),
    });
    return metadataFromPayload(
      await this.json<DriveFilePayload>(response),
      response.headers.get("etag"),
    );
  }

  async uploadFile(
    input: UploadDriveFileInput,
  ): Promise<DriveFileMetadata> {
    assertDriveFileId(input.parentId, "Drive parent ID");
    return this.createMultipart(
      {
        name: input.name,
        parents: [input.parentId],
        mimeType: input.mimeType,
        appProperties: input.appProperties ?? {},
      },
      input.mimeType,
      input.bytes,
    );
  }

  async listPermissions(fileId: string): Promise<DrivePermission[]> {
    assertDriveFileId(fileId);
    const url = new URL(
      `${DRIVE_API}/files/${encodeURIComponent(fileId)}/permissions`,
    );
    url.searchParams.set("fields", "permissions(id,type,role)");
    const response = await this.request(url);
    const payload = await this.json<{
      permissions?: Array<Record<string, unknown>>;
    }>(response);
    return (payload.permissions ?? []).flatMap((permission) => {
      if (
        typeof permission.id !== "string" ||
        !["anyone", "user", "group", "domain"].includes(
          String(permission.type),
        ) ||
        !["reader", "writer", "commenter", "owner"].includes(
          String(permission.role),
        )
      ) {
        return [];
      }
      return [
        {
          id: permission.id,
          type: permission.type as DrivePermission["type"],
          role: permission.role as DrivePermission["role"],
        },
      ];
    });
  }

  async setAnyoneReader(fileId: string): Promise<DrivePermission> {
    assertDriveFileId(fileId);
    const existing = (await this.listPermissions(fileId)).find(
      (permission) =>
        permission.type === "anyone" && permission.role === "reader",
    );
    if (existing) return existing;

    const url = new URL(
      `${DRIVE_API}/files/${encodeURIComponent(fileId)}/permissions`,
    );
    url.searchParams.set("fields", "id,type,role");
    const response = await this.request(url, {
      method: "POST",
      headers: { "content-type": "application/json; charset=UTF-8" },
      body: JSON.stringify({
        type: "anyone",
        role: "reader",
        allowFileDiscovery: false,
      }),
    });
    const permission = await this.json<Record<string, unknown>>(response);
    if (
      typeof permission.id !== "string" ||
      permission.type !== "anyone" ||
      permission.role !== "reader"
    ) {
      throw new DriveError("invalid_response");
    }
    return {
      id: permission.id,
      type: "anyone",
      role: "reader",
    };
  }

  async deletePermission(
    fileId: string,
    permissionId: string,
  ): Promise<void> {
    assertDriveFileId(fileId);
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(permissionId)) {
      throw new TypeError("Drive permission ID is invalid.");
    }
    const url = new URL(
      `${DRIVE_API}/files/${encodeURIComponent(fileId)}/permissions/${encodeURIComponent(permissionId)}`,
    );
    await this.request(url, { method: "DELETE" });
  }
}
