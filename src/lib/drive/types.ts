export const DRIVE_FOLDER_MIME_TYPE =
  "application/vnd.google-apps.folder" as const;
export const DRIVE_JSON_MIME_TYPE = "application/json" as const;
export const DRIVE_ZIP_MIME_TYPE = "application/zip" as const;

export interface DriveFileMetadata {
  id: string;
  name: string;
  mimeType: string;
  parents: string[];
  appProperties: Readonly<Record<string, string>>;
  ownedByMe?: boolean;
  resourceKey?: string;
  trashed?: boolean;
  version?: string;
  /**
   * Identifies the file's current content revision. Unlike `version`, which
   * Drive bumps for metadata-only changes such as permission edits, this moves
   * only when the bytes change, which is what concurrency checks care about.
   */
  headRevisionId?: string;
  createdTime?: string;
  modifiedTime?: string;
  size?: number;
  md5Checksum?: string;
  etag?: string;
}

export interface DrivePermission {
  id: string;
  type: "anyone" | "user" | "group" | "domain";
  role: "reader" | "writer" | "commenter" | "owner";
}

export interface DriveDownload {
  bytes: Uint8Array;
  contentType: string;
  etag?: string;
}

export interface FindDriveChildInput {
  parentId?: string;
  name: string;
  mimeType?: string;
  appProperties?: Readonly<Record<string, string>>;
}

export interface CreateDriveFolderInput {
  name: string;
  parentId?: string;
  appProperties?: Record<string, string>;
}

export interface CreateDriveJsonInput {
  name: string;
  parentId: string;
  value: unknown;
  appProperties?: Record<string, string>;
}

export interface UpdateDriveJsonOptions {
  expectedEtag?: string;
}

export interface MoveDriveFileInput {
  addParentId: string;
  removeParentIds: string[];
  expectedEtag?: string;
}

export interface UploadDriveFileInput {
  name: string;
  parentId: string;
  mimeType: string;
  bytes: Uint8Array;
  appProperties?: Record<string, string>;
}

export interface DriveAdapter {
  findChild(input: FindDriveChildInput): Promise<DriveFileMetadata | null>;
  /**
   * All non-trashed children of a folder. One listing replaces a metadata read
   * per child, which is what keeps publishing a large menu at a handful of
   * requests instead of hundreds.
   */
  listChildren(parentId: string): Promise<DriveFileMetadata[]>;
  getFile(fileId: string): Promise<DriveFileMetadata>;
  downloadFile(fileId: string): Promise<DriveDownload>;
  downloadJson(fileId: string): Promise<unknown>;
  createFolder(
    input: CreateDriveFolderInput,
  ): Promise<DriveFileMetadata>;
  createJsonFile(
    input: CreateDriveJsonInput,
  ): Promise<DriveFileMetadata>;
  updateJsonFile(
    fileId: string,
    value: unknown,
    options?: UpdateDriveJsonOptions,
  ): Promise<DriveFileMetadata>;
  updateFile(
    fileId: string,
    bytes: Uint8Array,
    mimeType: string,
    options?: UpdateDriveJsonOptions,
  ): Promise<DriveFileMetadata>;
  moveFile(
    fileId: string,
    input: MoveDriveFileInput,
  ): Promise<DriveFileMetadata>;
  trashFile(
    fileId: string,
    options?: UpdateDriveJsonOptions,
  ): Promise<DriveFileMetadata>;
  uploadFile(input: UploadDriveFileInput): Promise<DriveFileMetadata>;
  listPermissions(fileId: string): Promise<DrivePermission[]>;
  setAnyoneReader(fileId: string): Promise<DrivePermission>;
  deletePermission(fileId: string, permissionId: string): Promise<void>;
}

export interface StoredGoogleTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number;
}

export interface GoogleTokenStore {
  read(): Promise<StoredGoogleTokens | null>;
  write(tokens: StoredGoogleTokens): Promise<void>;
}

export interface GoogleTokenProvider {
  getAccessToken(options?: { forceRefresh?: boolean }): Promise<string>;
}
