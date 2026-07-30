/** Server-only: never import this module from a Client Component. */

import { createHash } from "node:crypto";
import { lstat, readFile, realpath } from "node:fs/promises";
import path from "node:path";

import { DriveError } from "@/lib/drive/errors";
import {
  imageFolderKindSchema,
  menuDriveSettingsSchema,
  type ImageFolderKind,
  type MenuDriveSettings,
  type MenuDriveSetup,
} from "@/lib/drive/menu-storage";
import {
  DRIVE_FOLDER_MIME_TYPE,
  DRIVE_JSON_MIME_TYPE,
  type DriveAdapter,
  type DriveFileMetadata,
  type DrivePermission,
} from "@/lib/drive/types";
import { mockMenu } from "@/lib/menu/mock-data";
import {
  createDraftFromPublic,
  getPublishedImageFileIds,
  sanitizeMenuForPublic,
} from "@/lib/menu/sanitize";
import {
  menuDraftSchema,
  publicMenuSchema,
} from "@/lib/menu/schemas";
import type { DraftMenu, PublicMenu } from "@/lib/menu/types";
import { publishedMenuFolderManifestSchema } from "@/lib/menu/published-folder";
import { isSafeLocalImagePath } from "@/lib/security/urls";

const APP_KEY = "cafeDigitalMenu";
const APP_VALUE = "v1";
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_PUBLIC_ASSET_COUNT = 256;
const MAX_PUBLIC_ASSET_TOTAL_BYTES = 64 * 1024 * 1024;
const IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const roleProperties = (role: string): Record<string, string> => ({
  [APP_KEY]: APP_VALUE,
  role,
});

export function driveVersionToken(
  file: DriveFileMetadata,
): string | undefined {
  return file.etag ?? file.version;
}

function jsonBytes(value: unknown): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(value, null, 2));
}

function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export interface PublishDraftOptions {
  expectedDraftEtag?: string;
  expectedPublishedEtag?: string;
  now?: Date;
}

export interface PublishDraftResult {
  menu: PublicMenu;
  publishedFile: DriveFileMetadata;
  manifestFile?: DriveFileMetadata;
  manifestSynchronized: boolean;
  draftFile?: DriveFileMetadata;
  draftSynchronized: boolean;
  warnings: PublishDraftWarning[];
  pendingAssetCleanupFileIds: string[];
  pendingTrashFileIds: string[];
}

export interface PublishDraftWarning {
  code:
    | "ASSET_CLEANUP_PENDING"
    | "CACHE_REVALIDATION_PENDING"
    | "CLEANUP_QUEUE_PERSIST_FAILED"
    | "DRAFT_SYNC_PENDING"
    | "MANIFEST_SYNC_PENDING"
    | "PUBLIC_ASSET_RETIREMENT_PENDING";
  message: string;
}

export interface UploadMenuImageInput {
  kind: ImageFolderKind;
  name: string;
  mimeType: string;
  bytes: Uint8Array;
}

type AssetFolderContext = {
  imageFolderIds: MenuDriveSetup["imageFolderIds"];
  publishedAssetsFolderId: string;
};

type PublicAssetRecord = {
  file: DriveFileMetadata;
  path: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  size: number;
  sha256: string;
};

type PublicMenuProjection = {
  menu: PublicMenu;
  assets: PublicAssetRecord[];
  createdFileIds: string[];
  privateSourceFileIds: string[];
};

function isManaged(
  file: DriveFileMetadata,
  expectedRole?: string,
): boolean {
  return (
    file.ownedByMe !== false &&
    file.appProperties[APP_KEY] === APP_VALUE &&
    (!expectedRole || file.appProperties.role === expectedRole)
  );
}

function extensionForMimeType(mimeType: string): string {
  switch (mimeType) {
    case "image/jpeg":
      return ".jpg";
    case "image/png":
      return ".png";
    case "image/webp":
      return ".webp";
    default:
      throw new DriveError("unsupported_media");
  }
}

function safeImageName(name: string, mimeType: string): string {
  const cleaned = name
    .normalize("NFKC")
    .replace(/[/\\\u0000-\u001F\u007F]/g, "-")
    .replace(/\.{2,}/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);
  const base =
    cleaned
      .replace(/\.(?:jpe?g|png|webp)$/i, "")
      .replace(/^[.\s-]+/, "") || "menu-image";
  return `${base}${extensionForMimeType(mimeType)}`;
}

export function detectImageMimeType(
  bytes: Uint8Array,
): "image/jpeg" | "image/png" | "image/webp" | undefined {
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
  ) {
    return "image/webp";
  }
  return undefined;
}

export class MenuDriveService {
  constructor(private readonly drive: DriveAdapter) {}

  async findSetup(): Promise<MenuDriveSetup | null> {
    const root = await this.drive.findChild({
      name: "Cafe Digital Menu",
      mimeType: DRIVE_FOLDER_MIME_TYPE,
      appProperties: roleProperties("root"),
    });
    if (!root) return null;

    const settings = await this.drive.findChild({
      parentId: root.id,
      name: "settings.json",
      mimeType: DRIVE_JSON_MIME_TYPE,
      appProperties: roleProperties("settings"),
    });
    if (!settings) return null;
    const parsed = menuDriveSettingsSchema.parse(
      await this.drive.downloadJson(settings.id),
    );
    if (
      !isManaged(root, "root") ||
      !isManaged(settings, "settings") ||
      parsed.rootFolderId !== root.id ||
      !settings.parents.includes(root.id)
    ) {
      throw new DriveError("forbidden", {
        message: "The Google Drive menu settings are not in the app folder.",
      });
    }
    if (
      !parsed.publishedMenuFolderId ||
      !parsed.publishedAssetsFolderId ||
      !parsed.publishedManifestFileId
    ) {
      return this.setup();
    }
    return {
      ...parsed,
      publishedMenuFolderId: parsed.publishedMenuFolderId,
      publishedAssetsFolderId: parsed.publishedAssetsFolderId,
      publishedManifestFileId: parsed.publishedManifestFileId,
      settingsFileId: settings.id,
    };
  }

  private async ensureFolder(
    name: string,
    role: string,
    parentId?: string,
  ): Promise<DriveFileMetadata> {
    const existing = await this.drive.findChild({
      parentId,
      name,
      mimeType: DRIVE_FOLDER_MIME_TYPE,
      appProperties: roleProperties(role),
    });
    if (existing) {
      if (!isManaged(existing, role)) {
        throw new DriveError("forbidden");
      }
      return existing;
    }

    return this.drive.createFolder({
      name,
      parentId,
      appProperties: roleProperties(role),
    });
  }

  private async ensureJsonFile(
    name: string,
    role: string,
    parentId: string,
    value: unknown,
  ): Promise<{ file: DriveFileMetadata; created: boolean }> {
    const existing = await this.drive.findChild({
      parentId,
      name,
      mimeType: DRIVE_JSON_MIME_TYPE,
      appProperties: roleProperties(role),
    });
    if (existing) {
      if (!isManaged(existing, role)) {
        throw new DriveError("forbidden");
      }
      return { file: existing, created: false };
    }

    return {
      file: await this.drive.createJsonFile({
        name,
        parentId,
        value,
        appProperties: roleProperties(role),
      }),
      created: true,
    };
  }

  async setup(initialDraft?: DraftMenu, now = new Date()): Promise<MenuDriveSetup> {
    const timestamp = now.toISOString();
    const fallbackDraft = menuDraftSchema.parse({
      ...createDraftFromPublic(mockMenu, now),
      revision: 0,
      publishedAt: null,
    });
    const draft = menuDraftSchema.parse(initialDraft ?? fallbackDraft);
    const initialPublic = sanitizeMenuForPublic(draft, {
      revision: Math.max(1, draft.revision),
      publishedAt: now,
    });

    const root = await this.ensureFolder(
      "Cafe Digital Menu",
      "root",
    );
    await this.removeAnyonePermissions(root.id);
    const imageRoot = await this.ensureFolder(
      "images",
      "images-root",
      root.id,
    );

    const imageFolders = {
      logo: await this.ensureFolder("logo", "images-logo", imageRoot.id),
      cover: await this.ensureFolder(
        "cover",
        "images-cover",
        imageRoot.id,
      ),
      categories: await this.ensureFolder(
        "categories",
        "images-categories",
        imageRoot.id,
      ),
      items: await this.ensureFolder(
        "items",
        "images-items",
        imageRoot.id,
      ),
    };

    const existingSettingsFile = await this.drive.findChild({
      parentId: root.id,
      name: "settings.json",
      mimeType: DRIVE_JSON_MIME_TYPE,
      appProperties: roleProperties("settings"),
    });
    let previousSettings: MenuDriveSettings | undefined;
    if (existingSettingsFile) {
      try {
        previousSettings = menuDriveSettingsSchema.parse(
          await this.drive.downloadJson(existingSettingsFile.id),
        );
      } catch {
        previousSettings = undefined;
      }
    }

    const draftResult = await this.ensureJsonFile(
      "draft-menu.json",
      "draft",
      root.id,
      draft,
    );

    const publicRoot = await this.ensureFolder(
      "Daily Dose Public Menu",
      "public-root",
      root.id,
    );
    const publicAssets = await this.ensureFolder(
      "assets",
      "public-assets",
      publicRoot.id,
    );
    await this.drive.setAnyoneReader(publicRoot.id);

    let publishedFile: DriveFileMetadata | undefined;
    if (previousSettings?.publishedMenuFileId) {
      publishedFile = await this.requireManagedFile(
        previousSettings.publishedMenuFileId,
        "published",
      );
    } else {
      publishedFile =
        (await this.drive.findChild({
          parentId: publicRoot.id,
          name: "published-menu.json",
          mimeType: DRIVE_JSON_MIME_TYPE,
          appProperties: roleProperties("published"),
        })) ??
        (await this.drive.findChild({
          parentId: root.id,
          name: "published-menu.json",
          mimeType: DRIVE_JSON_MIME_TYPE,
          appProperties: roleProperties("published"),
        })) ??
        undefined;
      if (publishedFile) {
        publishedFile = await this.requireManagedFile(
          publishedFile.id,
          "published",
        );
      }
    }
    if (
      publishedFile &&
      (publishedFile.name !== "published-menu.json" ||
        publishedFile.mimeType !== DRIVE_JSON_MIME_TYPE ||
        !publishedFile.parents.some(
          (parentId) =>
            parentId === root.id || parentId === publicRoot.id,
        ))
    ) {
      throw new DriveError("forbidden", {
        message:
          "The stable published menu file is outside the managed private or public folder.",
      });
    }

    const currentPublic = publishedFile
      ? publicMenuSchema.parse(
          await this.drive.downloadJson(publishedFile.id),
        )
      : initialPublic;
    const projection = await this.projectPublicMenuAssets(
      currentPublic,
      {
        imageFolderIds: {
          logo: imageFolders.logo.id,
          cover: imageFolders.cover.id,
          categories: imageFolders.categories.id,
          items: imageFolders.items.id,
        },
        publishedAssetsFolderId: publicAssets.id,
      },
    );

    const legacyDirectPermissionIds =
      publishedFile?.parents.includes(root.id)
        ? (await this.drive.listPermissions(publishedFile.id))
            .filter((permission) => permission.type === "anyone")
            .map((permission) => permission.id)
        : [];

    if (publishedFile) {
      publishedFile = await this.drive.updateJsonFile(
        publishedFile.id,
        projection.menu,
        {
          expectedEtag: publishedFile.etag,
        },
      );
      if (!publishedFile.parents.includes(publicRoot.id)) {
        publishedFile = await this.drive.moveFile(publishedFile.id, {
          addParentId: publicRoot.id,
          removeParentIds: [...publishedFile.parents],
          expectedEtag: publishedFile.etag,
        });
      }
    } else {
      publishedFile = await this.drive.createJsonFile({
        name: "published-menu.json",
        parentId: publicRoot.id,
        value: projection.menu,
        appProperties: roleProperties("published"),
      });
    }
    await this.deletePermissionIds(
      publishedFile.id,
      legacyDirectPermissionIds,
    );

    const menuBytes = jsonBytes(projection.menu);
    const manifest = this.buildPublicFolderManifest(
      projection.menu,
      menuBytes,
      publishedFile,
      projection.assets,
    );
    const manifestResult = await this.ensureJsonFile(
      "manifest.json",
      "public-manifest",
      publicRoot.id,
      manifest,
    );
    const manifestFile = manifestResult.created
      ? manifestResult.file
      : await this.drive.updateJsonFile(
          manifestResult.file.id,
          manifest,
          { expectedEtag: manifestResult.file.etag },
        );

    const cleanupCandidates = new Set([
      ...(previousSettings?.pendingAssetCleanupFileIds ?? []),
      ...projection.privateSourceFileIds,
      ...getPublishedImageFileIds(currentPublic),
    ]);
    const unresolvedCleanup = await this.makeAssetsPrivate(
      cleanupCandidates,
      {
        imageFolderIds: {
          logo: imageFolders.logo.id,
          cover: imageFolders.cover.id,
          categories: imageFolders.categories.id,
          items: imageFolders.items.id,
        },
        publishedAssetsFolderId: publicAssets.id,
      },
    );

    const pendingTrash = new Set(
      previousSettings?.pendingTrashFileIds ?? [],
    );
    if (previousSettings?.publishedMenuZipFileId) {
      pendingTrash.add(previousSettings.publishedMenuZipFileId);
    }
    const unresolvedTrash = await this.trashManagedFiles(pendingTrash, {
      publicAssetsFolderId: publicAssets.id,
      allowLegacyZip: true,
    });

    const settings: MenuDriveSettings = {
      schemaVersion: 1,
      rootFolderId: root.id,
      draftMenuFileId: draftResult.file.id,
      publishedMenuFileId: publishedFile.id,
      publishedMenuFolderId: publicRoot.id,
      publishedAssetsFolderId: publicAssets.id,
      publishedManifestFileId: manifestFile.id,
      imageRootFolderId: imageRoot.id,
      imageFolderIds: {
        logo: imageFolders.logo.id,
        cover: imageFolders.cover.id,
        categories: imageFolders.categories.id,
        items: imageFolders.items.id,
      },
      pendingAssetCleanupFileIds: unresolvedCleanup,
      pendingPublishedJsonSync: false,
      pendingTrashFileIds: unresolvedTrash,
      pendingManifestSync: false,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    const settingsResult = await this.ensureJsonFile(
      "settings.json",
      "settings",
      root.id,
      settings,
    );

    if (!settingsResult.created) {
      let createdAt = timestamp;
      try {
        const existingSettings = menuDriveSettingsSchema.parse(
          await this.drive.downloadJson(settingsResult.file.id),
        );
        createdAt = existingSettings.createdAt;
      } catch {
        // Repair malformed legacy settings while preserving the stable files.
      }
      settings.createdAt = createdAt;
      await this.drive.updateJsonFile(settingsResult.file.id, settings);
    }

    const parsedSettings = menuDriveSettingsSchema.parse(settings);
    return {
      ...parsedSettings,
      publishedMenuFolderId: publicRoot.id,
      publishedAssetsFolderId: publicAssets.id,
      publishedManifestFileId: manifestFile.id,
      settingsFileId: settingsResult.file.id,
    };
  }

  async loadSettings(settingsFileId: string): Promise<MenuDriveSetup> {
    const settingsFile = await this.requireManagedFile(
      settingsFileId,
      "settings",
    );
    const settings = menuDriveSettingsSchema.parse(
      await this.drive.downloadJson(settingsFileId),
    );
    if (
      !settings.publishedMenuFolderId ||
      !settings.publishedAssetsFolderId ||
      !settings.publishedManifestFileId
    ) {
      const migrated = await this.setup();
      if (migrated.settingsFileId !== settingsFileId) {
        throw new DriveError("forbidden", {
          message: "The Drive settings file is not managed by this menu.",
        });
      }
      return migrated;
    }
    const setup = { ...settings, settingsFileId };
    const root = await this.requireManagedFile(
      setup.rootFolderId,
      "root",
    );
    if (
      root.mimeType !== DRIVE_FOLDER_MIME_TYPE ||
      !settingsFile.parents.includes(root.id)
    ) {
      throw new DriveError("forbidden", {
        message: "The Google Drive menu settings are not in the app folder.",
      });
    }
    return {
      ...setup,
      publishedMenuFolderId: settings.publishedMenuFolderId,
      publishedAssetsFolderId: settings.publishedAssetsFolderId,
      publishedManifestFileId: settings.publishedManifestFileId,
    };
  }

  async loadDraft(draftFileId: string): Promise<DraftMenu> {
    await this.requireManagedFile(draftFileId, "draft");
    return menuDraftSchema.parse(await this.drive.downloadJson(draftFileId));
  }

  async loadDraftSnapshot(
    draftFileId: string,
  ): Promise<{ draft: DraftMenu; file: DriveFileMetadata }> {
    const file = await this.requireManagedFile(draftFileId, "draft");
    const download = await this.drive.downloadFile(draftFileId);
    let input: unknown;
    try {
      input = JSON.parse(new TextDecoder().decode(download.bytes)) as unknown;
    } catch (cause) {
      throw new DriveError("invalid_response", { cause });
    }
    if (!download.etag && !driveVersionToken(file)) {
      throw new DriveError("invalid_response", {
        message: "Google Drive did not return a draft version identifier.",
      });
    }
    return {
      draft: menuDraftSchema.parse(input),
      file: {
        ...file,
        ...(download.etag ? { etag: download.etag } : {}),
      },
    };
  }

  async getSetupFileVersions(
    setup: MenuDriveSetup,
  ): Promise<{
    draftFile: DriveFileMetadata;
    publishedFile: DriveFileMetadata;
    manifestFile: DriveFileMetadata;
  }> {
    const { settingsFileId, ...settingsInput } = setup;
    const parsedSettings = menuDriveSettingsSchema.parse(settingsInput);
    if (
      !parsedSettings.publishedMenuFolderId ||
      !parsedSettings.publishedAssetsFolderId ||
      !parsedSettings.publishedManifestFileId
    ) {
      throw new DriveError("configuration");
    }
    const parsedSetup: MenuDriveSetup = {
      ...parsedSettings,
      publishedMenuFolderId:
        parsedSettings.publishedMenuFolderId,
      publishedAssetsFolderId:
        parsedSettings.publishedAssetsFolderId,
      publishedManifestFileId:
        parsedSettings.publishedManifestFileId,
      settingsFileId,
    };
    const [draftFile, publishedFile, manifestFile] = await Promise.all([
      this.requireManagedFile(parsedSetup.draftMenuFileId, "draft"),
      this.requireManagedFile(
        parsedSetup.publishedMenuFileId,
        "published",
      ),
      this.requireManagedFile(
        parsedSetup.publishedManifestFileId,
        "public-manifest",
      ),
    ]);
    if (
      draftFile.mimeType !== DRIVE_JSON_MIME_TYPE ||
      publishedFile.mimeType !== DRIVE_JSON_MIME_TYPE ||
      manifestFile.mimeType !== DRIVE_JSON_MIME_TYPE ||
      !draftFile.parents.includes(parsedSetup.rootFolderId) ||
      !publishedFile.parents.includes(
        parsedSetup.publishedMenuFolderId,
      ) ||
      !manifestFile.parents.includes(
        parsedSetup.publishedMenuFolderId,
      )
    ) {
      throw new DriveError("forbidden", {
        message: "The menu JSON files are outside the managed app folder.",
      });
    }
    if (
      !draftFile.etag ||
      !publishedFile.etag ||
      !manifestFile.etag
    ) {
      if (
        !driveVersionToken(draftFile) ||
        !driveVersionToken(publishedFile) ||
        !driveVersionToken(manifestFile)
      ) {
        throw new DriveError("invalid_response", {
          message: "Google Drive did not return menu version identifiers.",
        });
      }
    }
    return { draftFile, publishedFile, manifestFile };
  }

  async saveDraft(
    draftFileId: string,
    input: unknown,
    options: { expectedEtag?: string; now?: Date } = {},
  ): Promise<DriveFileMetadata> {
    const current = await this.requireManagedFile(draftFileId, "draft");
    if (options.expectedEtag) {
      this.assertExpectedVersion(
        current,
        options.expectedEtag,
        "draft",
      );
    }
    const now = options.now ?? new Date();
    const draft = menuDraftSchema.parse({
      ...(typeof input === "object" && input !== null ? input : {}),
      updatedAt: now.toISOString(),
    });
    return this.drive.updateJsonFile(draftFileId, draft, {
      expectedEtag:
        current.etag === options.expectedEtag
          ? current.etag
          : undefined,
    });
  }

  async publishDraft(
    setup: MenuDriveSetup,
    input?: unknown,
    options: PublishDraftOptions = {},
  ): Promise<PublishDraftResult> {
    const { settingsFileId, ...settingsInput } = setup;
    const parsedSettings = menuDriveSettingsSchema.parse(settingsInput);
    if (!parsedSettings.publishedMenuZipFileId) {
      throw new DriveError("configuration", {
        message:
          "The stable published menu ZIP has not been configured yet.",
      });
    }
    const parsedSetup: MenuDriveSetup = {
      ...parsedSettings,
      publishedMenuZipFileId:
        parsedSettings.publishedMenuZipFileId,
      settingsFileId,
    };
    const graph = await this.validateSetupGraph(parsedSetup);
    this.assertExpectedEtag(
      graph.draft,
      options.expectedDraftEtag,
      "draft",
    );
    const expectedPublishedZipEtag =
      options.expectedPublishedZipEtag ??
      options.expectedPublishedEtag;
    this.assertExpectedEtag(
      graph.publishedZip,
      expectedPublishedZipEtag,
      "published menu ZIP",
    );

    const draft = menuDraftSchema.parse(
      input ??
        (await this.drive.downloadJson(parsedSetup.draftMenuFileId)),
    );
    const now = options.now ?? new Date();
    const previousArchive = await this.drive.downloadFile(
      parsedSetup.publishedMenuZipFileId,
    );
    // The ZIP is canonical. A broken compatibility JSON is remembered and
    // repaired after the ZIP commit instead of blocking an otherwise valid
    // publication.
    let previousJsonReadable = true;
    try {
      publicMenuSchema.parse(
        await this.drive.downloadJson(parsedSetup.publishedMenuFileId),
      );
    } catch {
      previousJsonReadable = false;
    }
    let previous: PublicMenu;
    try {
      previous = parsePublishedMenuArchive(previousArchive.bytes).menu;
    } catch (cause) {
      throw new DriveError("invalid_response", {
        message: "The canonical published menu ZIP is invalid.",
        cause,
      });
    }
    this.assertExpectedEtag(
      {
        ...graph.publishedZip,
        etag: previousArchive.etag ?? graph.publishedZip.etag,
      },
      expectedPublishedZipEtag,
      "published menu ZIP",
    );

    const nextRevision = Math.max(1, previous.revision + 1);
    const published = sanitizeMenuForPublic(draft, {
      revision: nextRevision,
      publishedAt: now,
    });
    const nextImageIds = getPublishedImageFileIds(published);
    const previousImageIds = getPublishedImageFileIds(previous);
    const updatedDraft = menuDraftSchema.parse({
      ...draft,
      revision: published.revision,
      publishedAt: published.publishedAt,
      updatedAt: now.toISOString(),
    });
    const publishedZip = createPublishedMenuZip(published);

    await Promise.all([
      this.drive.setAnyoneReader(parsedSetup.publishedMenuFileId),
      this.drive.setAnyoneReader(parsedSetup.publishedMenuZipFileId),
    ]);
    const { newlyGranted: newlyPublic } =
      await this.grantAssetsPublic(nextImageIds, parsedSetup);
    let publishedZipFile: DriveFileMetadata;
    try {
      publishedZipFile = await this.drive.updateFile(
        parsedSetup.publishedMenuZipFileId,
        publishedZip,
        DRIVE_ZIP_MIME_TYPE,
        { expectedEtag: expectedPublishedZipEtag },
      );
    } catch (error) {
      await Promise.allSettled(
        newlyPublic.map(({ fileId, permissionId }) =>
          this.drive.deletePermission(fileId, permissionId),
        ),
      );
      throw error;
    }

    // The stable public ZIP write above is the canonical commit point.
    // Everything below is recoverable maintenance and must not report that
    // publish failed.
    const warnings: PublishDraftWarning[] = [];
    let publishedFile = graph.published;
    let publishedJsonSynchronized = false;
    try {
      if (!graph.published.etag) {
        throw new DriveError("invalid_response", {
          message:
            "Google Drive did not return a JSON backup version identifier.",
        });
      }
      publishedFile = await this.drive.updateJsonFile(
        parsedSetup.publishedMenuFileId,
        published,
        { expectedEtag: graph.published.etag },
      );
      publishedJsonSynchronized = true;
    } catch {
      warnings.push({
        code: "PUBLISHED_JSON_SYNC_PENDING",
        message:
          previousJsonReadable
            ? "The menu ZIP is live, but the compatibility JSON backup still needs synchronization."
            : "The menu ZIP is live, but the invalid compatibility JSON backup could not be repaired.",
      });
    }

    const cleanupQueue = new Set([
      ...parsedSetup.pendingAssetCleanupFileIds,
      ...previousImageIds,
    ]);
    const cleanupCandidates = [...cleanupQueue].filter(
      (fileId) => !nextImageIds.has(fileId),
    );
    const unresolvedCleanup = await this.makeAssetsPrivate(
      cleanupCandidates,
      parsedSetup,
    );
    if (unresolvedCleanup.length > 0) {
      warnings.push({
        code: "ASSET_CLEANUP_PENDING",
        message:
          "The menu is live, but some retired image permissions still need cleanup.",
      });
    }
    try {
      await this.persistAssetCleanupQueue(
        parsedSetup,
        cleanupQueue,
        unresolvedCleanup,
        !publishedJsonSynchronized,
        now,
      );
    } catch {
      warnings.push({
        code: "CLEANUP_QUEUE_PERSIST_FAILED",
        message:
          "The menu is live, but the image-cleanup recovery queue could not be updated.",
      });
    }

    let draftFile: DriveFileMetadata | undefined;
    try {
      draftFile = await this.drive.updateJsonFile(
        parsedSetup.draftMenuFileId,
        updatedDraft,
        { expectedEtag: options.expectedDraftEtag },
      );
    } catch {
      warnings.push({
        code: "DRAFT_SYNC_PENDING",
        message:
          "The menu is live, but the private draft changed concurrently and was not overwritten.",
      });
    }

    return {
      menu: published,
      publishedFile,
      publishedZipFile,
      publishedJsonSynchronized,
      draftFile,
      draftSynchronized: Boolean(draftFile),
      warnings,
      pendingAssetCleanupFileIds: unresolvedCleanup,
    };
  }

  async uploadImage(
    setup: MenuDriveSetup,
    input: UploadMenuImageInput,
  ): Promise<DriveFileMetadata> {
    const { settingsFileId: _settingsFileId, ...settingsInput } = setup;
    void _settingsFileId;
    const parsedSetup = menuDriveSettingsSchema.parse(settingsInput);
    const kind = imageFolderKindSchema.parse(input.kind);
    const normalizedMimeType = input.mimeType.toLowerCase().trim();
    if (!IMAGE_MIME_TYPES.has(normalizedMimeType)) {
      throw new DriveError("unsupported_media");
    }
    if (input.bytes.byteLength === 0) {
      throw new DriveError("unsupported_media");
    }
    if (input.bytes.byteLength > MAX_IMAGE_BYTES) {
      throw new DriveError("file_too_large");
    }

    const detected = detectImageMimeType(input.bytes);
    if (!detected || detected !== normalizedMimeType) {
      throw new DriveError("unsupported_media", {
        message: "The image content does not match its declared type.",
      });
    }

    const folderId = parsedSetup.imageFolderIds[kind];
    const [folder, imageRoot] = await Promise.all([
      this.requireManagedFile(folderId, `images-${kind}`),
      this.requireManagedFile(
        parsedSetup.imageRootFolderId,
        "images-root",
      ),
    ]);
    if (
      folder.mimeType !== DRIVE_FOLDER_MIME_TYPE ||
      imageRoot.mimeType !== DRIVE_FOLDER_MIME_TYPE ||
      !folder.parents.includes(imageRoot.id)
    ) {
      throw new DriveError("forbidden", {
        message: "The selected image folder is not managed by this menu.",
      });
    }
    return this.drive.uploadFile({
      name: safeImageName(input.name, detected),
      parentId: folderId,
      mimeType: detected,
      bytes: input.bytes,
      appProperties: {
        ...roleProperties("image"),
        imageKind: kind,
      },
    });
  }

  async makeAssetsPublic(
    fileIds: Iterable<string>,
  ): Promise<DrivePermission[]> {
    return (await this.grantAssetsPublic(fileIds)).permissions;
  }

  private async grantAssetsPublic(
    fileIds: Iterable<string>,
    setup?: MenuDriveSetup,
  ): Promise<{
    permissions: DrivePermission[];
    newlyGranted: Array<{
      fileId: string;
      permissionId: string;
    }>;
  }> {
    const permissions: DrivePermission[] = [];
    const newlyGranted: Array<{
      fileId: string;
      permissionId: string;
    }> = [];
    try {
      for (const fileId of new Set(fileIds)) {
        const file = setup
          ? await this.requireManagedImage(setup, fileId)
          : await this.requireManagedFile(fileId, "image");
        if (!IMAGE_MIME_TYPES.has(file.mimeType)) {
          throw new DriveError("unsupported_media");
        }
        const existing = (await this.drive.listPermissions(fileId)).find(
          (permission) =>
            permission.type === "anyone" &&
            permission.role === "reader",
        );
        const permission =
          existing ?? (await this.drive.setAnyoneReader(fileId));
        permissions.push(permission);
        if (!existing) {
          newlyGranted.push({
            fileId,
            permissionId: permission.id,
          });
        }
      }
    } catch (error) {
      await Promise.allSettled(
        newlyGranted.map(({ fileId, permissionId }) =>
          this.drive.deletePermission(fileId, permissionId),
        ),
      );
      throw error;
    }
    return { permissions, newlyGranted };
  }

  async makeAssetsPrivate(
    fileIds: Iterable<string>,
    setup?: MenuDriveSetup,
  ): Promise<string[]> {
    const unresolved: string[] = [];
    for (const fileId of new Set(fileIds)) {
      let file: DriveFileMetadata;
      try {
        file = setup
          ? await this.requireManagedImage(setup, fileId)
          : await this.requireManagedFile(fileId, "image");
      } catch (error) {
        if (
          error instanceof DriveError &&
          error.code === "not_found"
        ) {
          continue;
        }
        unresolved.push(fileId);
        continue;
      }
      if (!IMAGE_MIME_TYPES.has(file.mimeType)) {
        unresolved.push(fileId);
        continue;
      }
      try {
        const permissions = await this.drive.listPermissions(fileId);
        const results = await Promise.allSettled(
          permissions
            .filter((permission) => permission.type === "anyone")
            .map((permission) =>
              this.drive.deletePermission(fileId, permission.id),
            ),
        );
        if (results.some((result) => result.status === "rejected")) {
          unresolved.push(fileId);
        }
      } catch {
        unresolved.push(fileId);
      }
    }
    return unresolved;
  }

  async getManagedImage(
    setup: MenuDriveSetup,
    fileId: string,
  ): Promise<DriveFileMetadata> {
    const { settingsFileId, ...settingsInput } = setup;
    const parsed = menuDriveSettingsSchema.parse(settingsInput);
    return this.requireManagedImage(
      {
        ...parsed,
        publishedMenuZipFileId: setup.publishedMenuZipFileId,
        settingsFileId,
      },
      fileId,
    );
  }

  private async requireManagedImage(
    setup: MenuDriveSetup,
    fileId: string,
  ): Promise<DriveFileMetadata> {
    const file = await this.requireManagedFile(fileId, "image");
    const allowedParents = new Set(Object.values(setup.imageFolderIds));
    if (
      !IMAGE_MIME_TYPES.has(file.mimeType) ||
      !file.parents.some((parentId) => allowedParents.has(parentId))
    ) {
      throw new DriveError("forbidden", {
        message:
          "The selected image is not inside this menu's managed image folders.",
      });
    }
    return file;
  }

  private async requireManagedFile(
    fileId: string,
    role?: string,
  ): Promise<DriveFileMetadata> {
    const file = await this.drive.getFile(fileId);
    if (!isManaged(file, role)) {
      throw new DriveError("forbidden", {
        message: "The selected file is not managed by this application.",
      });
    }
    return file;
  }

  private assertExpectedEtag(
    file: DriveFileMetadata,
    expectedEtag: string | undefined,
    label: string,
  ): void {
    if (!expectedEtag) {
      throw new DriveError("precondition_required", {
        message: `Reload the ${label} before publishing.`,
      });
    }
    if (!file.etag) {
      throw new DriveError("invalid_response", {
        message: `Google Drive did not return a version identifier for the ${label}.`,
      });
    }
    if (file.etag !== expectedEtag) {
      throw new DriveError("conflict", {
        status: 412,
        message: `The ${label} changed since it was loaded.`,
      });
    }
  }

  private async persistAssetCleanupQueue(
    setup: MenuDriveSetup,
    reconciledFileIds: Iterable<string>,
    unresolvedFileIds: Iterable<string>,
    pendingPublishedJsonSync: boolean,
    now: Date,
  ): Promise<void> {
    const reconciled = new Set(reconciledFileIds);
    const unresolved = new Set(unresolvedFileIds);
    let lastConflict: unknown;

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const metadata = await this.requireManagedFile(
        setup.settingsFileId,
        "settings",
      );
      if (!metadata.etag) {
        throw new DriveError("invalid_response", {
          message:
            "Google Drive did not return a settings version identifier.",
        });
      }
      const current = menuDriveSettingsSchema.parse(
        await this.drive.downloadJson(setup.settingsFileId),
      );
      const next = new Set(current.pendingAssetCleanupFileIds);
      for (const fileId of reconciled) next.delete(fileId);
      for (const fileId of unresolved) next.add(fileId);
      const pendingAssetCleanupFileIds = [...next].sort();
      const unchanged =
        pendingAssetCleanupFileIds.length ===
          current.pendingAssetCleanupFileIds.length &&
        pendingAssetCleanupFileIds.every(
          (fileId, index) =>
            fileId ===
            [...current.pendingAssetCleanupFileIds].sort()[index],
        ) &&
        pendingPublishedJsonSync ===
          current.pendingPublishedJsonSync;
      if (unchanged) return;

      try {
        await this.drive.updateJsonFile(
          setup.settingsFileId,
          {
            ...current,
            pendingAssetCleanupFileIds,
            pendingPublishedJsonSync,
            updatedAt: now.toISOString(),
          },
          { expectedEtag: metadata.etag },
        );
        return;
      } catch (error) {
        if (
          error instanceof DriveError &&
          error.code === "conflict"
        ) {
          lastConflict = error;
          continue;
        }
        throw error;
      }
    }
    throw (
      lastConflict ??
      new DriveError("conflict", {
        message: "The image cleanup queue changed concurrently.",
      })
    );
  }

  private async validateSetupGraph(
    setup: MenuDriveSetup,
    settingsFile?: DriveFileMetadata,
  ): Promise<{
    draft: DriveFileMetadata;
    published: DriveFileMetadata;
    publishedZip: DriveFileMetadata;
  }> {
    const [
      root,
      settings,
      draft,
      published,
      publishedZip,
      imageRoot,
      logo,
      cover,
      categories,
      items,
    ] = await Promise.all([
      this.requireManagedFile(setup.rootFolderId, "root"),
      settingsFile
        ? Promise.resolve(settingsFile)
        : this.requireManagedFile(setup.settingsFileId, "settings"),
      this.requireManagedFile(setup.draftMenuFileId, "draft"),
      this.requireManagedFile(setup.publishedMenuFileId, "published"),
      this.requireManagedFile(
        setup.publishedMenuZipFileId,
        "published-zip",
      ),
      this.requireManagedFile(setup.imageRootFolderId, "images-root"),
      this.requireManagedFile(setup.imageFolderIds.logo, "images-logo"),
      this.requireManagedFile(setup.imageFolderIds.cover, "images-cover"),
      this.requireManagedFile(
        setup.imageFolderIds.categories,
        "images-categories",
      ),
      this.requireManagedFile(setup.imageFolderIds.items, "images-items"),
    ]);

    const hasParent = (
      file: DriveFileMetadata,
      parent: DriveFileMetadata,
    ): boolean => file.parents.includes(parent.id);
    const valid =
      root.mimeType === DRIVE_FOLDER_MIME_TYPE &&
      settings.mimeType === DRIVE_JSON_MIME_TYPE &&
      draft.mimeType === DRIVE_JSON_MIME_TYPE &&
      published.mimeType === DRIVE_JSON_MIME_TYPE &&
      publishedZip.mimeType === DRIVE_ZIP_MIME_TYPE &&
      imageRoot.mimeType === DRIVE_FOLDER_MIME_TYPE &&
      logo.mimeType === DRIVE_FOLDER_MIME_TYPE &&
      cover.mimeType === DRIVE_FOLDER_MIME_TYPE &&
      categories.mimeType === DRIVE_FOLDER_MIME_TYPE &&
      items.mimeType === DRIVE_FOLDER_MIME_TYPE &&
      hasParent(settings, root) &&
      hasParent(draft, root) &&
      hasParent(published, root) &&
      hasParent(publishedZip, root) &&
      hasParent(imageRoot, root) &&
      hasParent(logo, imageRoot) &&
      hasParent(cover, imageRoot) &&
      hasParent(categories, imageRoot) &&
      hasParent(items, imageRoot);
    if (!valid) {
      throw new DriveError("forbidden", {
        message: "The Google Drive menu folder structure is invalid.",
      });
    }
    return { draft, published, publishedZip };
  }
}

export const imageUploadLimits = {
  maxBytes: MAX_IMAGE_BYTES,
  mimeTypes: [...IMAGE_MIME_TYPES],
} as const;
