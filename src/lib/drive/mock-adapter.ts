import { assertDriveFileId } from "./file-id";
import { DriveError } from "./errors";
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
  type MoveDriveFileInput,
  type UpdateDriveJsonOptions,
  type UploadDriveFileInput,
} from "./types";

interface MockFile {
  metadata: DriveFileMetadata;
  bytes: Uint8Array;
  permissions: DrivePermission[];
  version: number;
}

export interface MockDriveSnapshotFile {
  metadata: DriveFileMetadata;
  text?: string;
  bytes?: Uint8Array;
  permissions: DrivePermission[];
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function cloneMetadata(metadata: DriveFileMetadata): DriveFileMetadata {
  return {
    ...metadata,
    parents: [...metadata.parents],
    appProperties: { ...metadata.appProperties },
  };
}

/**
 * Stands in for Drive's md5Checksum. Consumers only compare the string for
 * equality, so a fast dependency-free FNV-1a fingerprint (run forwards and
 * backwards) is sufficient and keeps the mock importable outside Node.
 */
function contentFingerprint(bytes: Uint8Array): string {
  let forward = 0x811c9dc5;
  let backward = 0x811c9dc5;
  for (let index = 0; index < bytes.length; index += 1) {
    forward = Math.imul(forward ^ bytes[index], 0x01000193) >>> 0;
    backward =
      Math.imul(backward ^ bytes[bytes.length - 1 - index], 0x01000193) >>> 0;
  }
  return `mockmd5-${bytes.length}-${forward.toString(16)}-${backward.toString(16)}`;
}

export class MockDriveAdapter implements DriveAdapter {
  private readonly files = new Map<string, MockFile>();
  private sequence = 0;

  constructor(seed: readonly MockDriveSnapshotFile[] = []) {
    for (const file of seed) {
      assertDriveFileId(file.metadata.id);
      this.files.set(file.metadata.id, {
        metadata: cloneMetadata(file.metadata),
        bytes: file.bytes?.slice() ?? encoder.encode(file.text ?? ""),
        permissions: file.permissions.map((permission) => ({
          ...permission,
        })),
        version: 1,
      });
    }
  }

  private nextId(): string {
    let id: string;
    do {
      this.sequence += 1;
      id = `mockDriveFile_${String(this.sequence).padStart(20, "0")}`;
    } while (this.files.has(id));
    return id;
  }

  private requireFile(fileId: string): MockFile {
    assertDriveFileId(fileId);
    const file = this.files.get(fileId);
    if (!file) throw new DriveError("not_found", { status: 404 });
    return file;
  }

  private create(
    name: string,
    mimeType: string,
    parentId: string | undefined,
    bytes: Uint8Array,
    appProperties: Record<string, string> = {},
  ): DriveFileMetadata {
    if (parentId) {
      const parent = this.requireFile(parentId);
      if (parent.metadata.mimeType !== DRIVE_FOLDER_MIME_TYPE) {
        throw new DriveError("invalid_response", {
          message: "The selected Drive parent is not a folder.",
        });
      }
    }

    const id = this.nextId();
    const now = new Date().toISOString();
    const metadata: DriveFileMetadata = {
      id,
      name,
      mimeType,
      parents: parentId ? [parentId] : [],
      appProperties: { ...appProperties },
      ownedByMe: true,
      resourceKey: `mockResourceKey_${id}`,
      trashed: false,
      version: "1",
      createdTime: now,
      modifiedTime: now,
      size: bytes.byteLength,
      md5Checksum: contentFingerprint(bytes),
      etag: `"mock-${id}-1"`,
    };
    this.files.set(id, {
      metadata,
      bytes: bytes.slice(),
      permissions: [],
      version: 1,
    });
    return cloneMetadata(metadata);
  }

  async findChild(
    input: FindDriveChildInput,
  ): Promise<DriveFileMetadata | null> {
    if (input.parentId) {
      assertDriveFileId(input.parentId, "Drive parent ID");
    }
    for (const file of this.files.values()) {
      if (
        file.metadata.trashed !== true &&
        file.metadata.name === input.name &&
        (input.parentId
          ? file.metadata.parents.includes(input.parentId)
          : file.metadata.parents.length === 0) &&
        (!input.mimeType || file.metadata.mimeType === input.mimeType) &&
        Object.entries(input.appProperties ?? {}).every(
          ([key, value]) => file.metadata.appProperties[key] === value,
        )
      ) {
        return cloneMetadata(file.metadata);
      }
    }
    return null;
  }


  async listChildren(parentId: string): Promise<DriveFileMetadata[]> {
    assertDriveFileId(parentId, "Drive parent ID");
    const children: DriveFileMetadata[] = [];
    for (const file of this.files.values()) {
      if (
        file.metadata.trashed !== true &&
        file.metadata.parents.includes(parentId)
      ) {
        children.push(cloneMetadata(file.metadata));
      }
    }
    return children;
  }

  async getFile(fileId: string): Promise<DriveFileMetadata> {
    return cloneMetadata(this.requireFile(fileId).metadata);
  }

  async downloadFile(fileId: string): Promise<DriveDownload> {
    const file = this.requireFile(fileId);
    return {
      bytes: file.bytes.slice(),
      contentType: file.metadata.mimeType,
      etag: file.metadata.etag,
    };
  }

  async downloadJson(fileId: string): Promise<unknown> {
    const file = this.requireFile(fileId);
    try {
      return JSON.parse(decoder.decode(file.bytes)) as unknown;
    } catch (cause) {
      throw new DriveError("invalid_response", { cause });
    }
  }

  async createFolder(
    input: CreateDriveFolderInput,
  ): Promise<DriveFileMetadata> {
    return this.create(
      input.name,
      DRIVE_FOLDER_MIME_TYPE,
      input.parentId,
      new Uint8Array(),
      input.appProperties,
    );
  }

  async createJsonFile(
    input: CreateDriveJsonInput,
  ): Promise<DriveFileMetadata> {
    return this.create(
      input.name,
      DRIVE_JSON_MIME_TYPE,
      input.parentId,
      encoder.encode(JSON.stringify(input.value, null, 2)),
      input.appProperties,
    );
  }

  async updateJsonFile(
    fileId: string,
    value: unknown,
    options: UpdateDriveJsonOptions = {},
  ): Promise<DriveFileMetadata> {
    const file = this.requireFile(fileId);
    if (
      options.expectedEtag &&
      options.expectedEtag !== file.metadata.etag
    ) {
      throw new DriveError("conflict", { status: 412 });
    }

    file.bytes = encoder.encode(JSON.stringify(value, null, 2));
    file.version += 1;
    file.metadata = {
      ...file.metadata,
      modifiedTime: new Date().toISOString(),
      size: file.bytes.byteLength,
      md5Checksum: contentFingerprint(file.bytes),
      etag: `"mock-${fileId}-${file.version}"`,
      version: String(file.version),
    };
    return cloneMetadata(file.metadata);
  }

  async updateFile(
    fileId: string,
    bytes: Uint8Array,
    mimeType: string,
    options: UpdateDriveJsonOptions = {},
  ): Promise<DriveFileMetadata> {
    const file = this.requireFile(fileId);
    if (
      options.expectedEtag &&
      options.expectedEtag !== file.metadata.etag
    ) {
      throw new DriveError("conflict", { status: 412 });
    }
    file.bytes = bytes.slice();
    file.version += 1;
    file.metadata = {
      ...file.metadata,
      mimeType,
      modifiedTime: new Date().toISOString(),
      size: file.bytes.byteLength,
      md5Checksum: contentFingerprint(file.bytes),
      etag: `"mock-${fileId}-${file.version}"`,
      version: String(file.version),
    };
    return cloneMetadata(file.metadata);
  }

  async moveFile(
    fileId: string,
    input: MoveDriveFileInput,
  ): Promise<DriveFileMetadata> {
    const file = this.requireFile(fileId);
    const parent = this.requireFile(input.addParentId);
    if (parent.metadata.mimeType !== DRIVE_FOLDER_MIME_TYPE) {
      throw new DriveError("invalid_response", {
        message: "The selected Drive parent is not a folder.",
      });
    }
    if (
      input.expectedEtag &&
      input.expectedEtag !== file.metadata.etag
    ) {
      throw new DriveError("conflict", { status: 412 });
    }
    const removed = new Set(input.removeParentIds);
    file.version += 1;
    file.metadata = {
      ...file.metadata,
      parents: [
        ...file.metadata.parents.filter(
          (parentId) => !removed.has(parentId),
        ),
        input.addParentId,
      ].filter(
        (parentId, index, parents) =>
          parents.indexOf(parentId) === index,
      ),
      modifiedTime: new Date().toISOString(),
      etag: `"mock-${fileId}-${file.version}"`,
      version: String(file.version),
    };
    return cloneMetadata(file.metadata);
  }

  async trashFile(
    fileId: string,
    options: UpdateDriveJsonOptions = {},
  ): Promise<DriveFileMetadata> {
    const file = this.requireFile(fileId);
    if (
      options.expectedEtag &&
      options.expectedEtag !== file.metadata.etag
    ) {
      throw new DriveError("conflict", { status: 412 });
    }
    file.version += 1;
    file.metadata = {
      ...file.metadata,
      trashed: true,
      modifiedTime: new Date().toISOString(),
      etag: `"mock-${fileId}-${file.version}"`,
      version: String(file.version),
    };
    return cloneMetadata(file.metadata);
  }

  async uploadFile(
    input: UploadDriveFileInput,
  ): Promise<DriveFileMetadata> {
    return this.create(
      input.name,
      input.mimeType,
      input.parentId,
      input.bytes,
      input.appProperties,
    );
  }

  async listPermissions(fileId: string): Promise<DrivePermission[]> {
    return this.requireFile(fileId).permissions.map((permission) => ({
      ...permission,
    }));
  }

  async setAnyoneReader(fileId: string): Promise<DrivePermission> {
    const file = this.requireFile(fileId);
    const existing = file.permissions.find(
      (permission) =>
        permission.type === "anyone" && permission.role === "reader",
    );
    if (existing) return { ...existing };

    const permission: DrivePermission = {
      id: `mockPermission_${String(file.permissions.length + 1).padStart(12, "0")}`,
      type: "anyone",
      role: "reader",
    };
    file.permissions.push(permission);
    return { ...permission };
  }

  async deletePermission(
    fileId: string,
    permissionId: string,
  ): Promise<void> {
    const file = this.requireFile(fileId);
    const index = file.permissions.findIndex(
      (permission) => permission.id === permissionId,
    );
    if (index >= 0) file.permissions.splice(index, 1);
  }

  snapshot(): MockDriveSnapshotFile[] {
    return [...this.files.values()].map((file) => ({
      metadata: cloneMetadata(file.metadata),
      ...(file.metadata.mimeType === DRIVE_JSON_MIME_TYPE
        ? { text: decoder.decode(file.bytes) }
        : { bytes: file.bytes.slice() }),
      permissions: file.permissions.map((permission) => ({
        ...permission,
      })),
    }));
  }
}
