/** Server-only: never import this module from a Client Component. */

import { createHash } from "node:crypto";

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
import {
  isPristineBundledSampleMenu,
  mockMenu,
} from "@/lib/menu/mock-data";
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
import {
  publishedMenuFolderManifestSchema,
  type PublishedMenuFolderManifest,
} from "@/lib/menu/published-folder";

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

/**
 * Drive v3 sends no ETag, so concurrency tokens come from the file itself.
 * `headRevisionId` is preferred over `version` because Drive bumps `version`
 * for metadata-only changes — notably the permission edits publishing performs
 * — which would report a conflict on a file whose content never moved.
 */
export function driveVersionToken(
  file: DriveFileMetadata,
): string | undefined {
  return file.etag ?? file.headRevisionId ?? file.version;
}

/**
 * Drive omits ETag headers on metadata responses, so `etag` is usually absent
 * while `version` is present. Callers outside this service need one stable
 * concurrency token, so every file handed back carries `etag = etag ?? version`
 * and the optimistic-concurrency helpers below compare against that same token.
 *
 * Raw adapter metadata is still used for `If-Match`, which only accepts a real
 * ETag; see {@link MenuDriveService.ifMatchEtag}.
 */
function withVersionToken(file: DriveFileMetadata): DriveFileMetadata {
  const token = driveVersionToken(file);
  return token ? { ...file, etag: token } : file;
}

/**
 * A write response's own `version` is not a usable precondition: Drive settles
 * a file's version after the upload, so the counter echoed back can already be
 * behind what the next `files.get` reports. Callers send their token back as an
 * optimistic-concurrency check that is validated against a fresh read, so the
 * token has to be produced by that same kind of read or every write would poison
 * the next one with a permanent false conflict.
 */
async function settledVersionToken(
  drive: DriveAdapter,
  file: DriveFileMetadata,
): Promise<DriveFileMetadata> {
  try {
    const token = driveVersionToken(await drive.getFile(file.id));
    return token ? { ...file, etag: token } : withVersionToken(file);
  } catch {
    return withVersionToken(file);
  }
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

/**
 * The only part of a setup that permission bookkeeping needs. Keeping it narrow
 * lets `setup()` reuse these helpers before a full setup record exists.
 */
type ManagedImageContext = Pick<MenuDriveSetup, "imageFolderIds">;

type PublicAssetRecord = {
  file: DriveFileMetadata;
  path: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  size: number;
  sha256: string;
};

type PublicAssetProjectionCache = MenuDriveSettings["publicAssetProjectionCache"];

type PublicMenuProjection = {
  menu: PublicMenu;
  assets: PublicAssetRecord[];
  createdFileIds: string[];
  privateSourceFileIds: string[];
  /**
   * Private sources owed a permission sweep: those whose copy was uploaded
   * this projection, plus any the previously persisted memo does not vouch
   * for — which retries sources whose post-sweep bookkeeping failed to save.
   */
  sweepSourceFileIds: string[];
  /** Fresh memo for the next publish; contains only currently referenced sources. */
  projectionCache: PublicAssetProjectionCache;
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

/**
 * Rewrites every Drive image reference in a public menu through `replacements`.
 * Unmapped references are left alone so a menu that is already projected stays
 * byte-identical on a repeat publish.
 */
function remapPublicMenuAssets(
  menu: PublicMenu,
  replacements: ReadonlyMap<string, string>,
): PublicMenu {
  const remap = <T extends string | null | undefined>(fileId: T): T =>
    (fileId ? (replacements.get(fileId) ?? fileId) : fileId) as T;

  return publicMenuSchema.parse({
    ...menu,
    business: {
      ...menu.business,
      logoFileId: remap(menu.business.logoFileId),
      coverFileId: remap(menu.business.coverFileId),
    },
    categories: menu.categories.map((category) => ({
      ...category,
      imageFileId: remap(category.imageFileId),
    })),
    items: menu.items.map((item) => ({
      ...item,
      imageFileId: remap(item.imageFileId),
      galleryFileIds: item.galleryFileIds.map(
        (fileId) => replacements.get(fileId) ?? fileId,
      ),
    })),
  });
}

/**
 * Orders manifest entries with the same raw comparisons the manifest schema
 * validates, so a manifest this service builds always parses back.
 */
function compareManifestEntries(
  left: { path: string; fileId: string },
  right: { path: string; fileId: string },
): number {
  if (left.path !== right.path) return left.path < right.path ? -1 : 1;
  if (left.fileId === right.fileId) return 0;
  return left.fileId < right.fileId ? -1 : 1;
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
      previousSettings?.publicAssetProjectionCache,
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
      publicAssetProjectionCache: projection.projectionCache,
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
    // The metadata token wins over the media download's ETag: saveDraft compares
    // what the caller sends back against the metadata token, so handing out the
    // download ETag would make every subsequent save look like a conflict.
    const versionToken = driveVersionToken(file) ?? download.etag;
    return {
      draft: menuDraftSchema.parse(input),
      file: {
        ...file,
        ...(versionToken ? { etag: versionToken } : {}),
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
    return {
      draftFile: withVersionToken(draftFile),
      publishedFile: withVersionToken(publishedFile),
      manifestFile: withVersionToken(manifestFile),
    };
  }

  async saveDraft(
    draftFileId: string,
    input: unknown,
    options: {
      expectedEtag?: string;
      now?: Date;
      /**
       * Permits writing the bundled sample over a real menu. Only a deliberate
       * "reset to sample" action should set this.
       */
      allowSampleReset?: boolean;
    } = {},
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

    /*
      A stale tab, a replayed autosave, or a recovery whose response was lost
      can all send the bundled sample long after the real menu was saved.
      Nothing except an explicit reset should be able to erase a real menu with
      demo content, so that write is refused here rather than trusted.
    */
    if (!options.allowSampleReset && isPristineBundledSampleMenu(draft)) {
      const stored = menuDraftSchema.safeParse(
        await this.drive.downloadJson(draftFileId),
      );
      if (stored.success && !isPristineBundledSampleMenu(stored.data)) {
        throw new DriveError("conflict", {
          status: 409,
          message:
            "Refusing to replace the saved menu with the sample menu. Reload the page.",
        });
      }
    }
    return settledVersionToken(
      this.drive,
      await this.drive.updateJsonFile(draftFileId, draft, {
        expectedEtag: this.ifMatchEtag(current, options.expectedEtag),
      }),
    );
  }

  /**
   * Rebuilds the private draft from the live published menu and saves it.
   *
   * This is the recovery path for a draft that was lost or reverted to the
   * bundled sample while the published menu still holds the owner's real
   * content — the published file is treated as the source of truth because it
   * is the one the owner actually shipped.
   *
   * Published menus reference the public asset copies, whose names are content
   * hashes. The private originals are named after the entries they belong to by
   * {@link safeImageName}, so each image is remapped by looking up that
   * deterministic filename in the private folders. When no original is found
   * the public copy's ID is kept: publishing accepts either, so the menu stays
   * publishable and only the admin preview degrades to a placeholder.
   */
  async rebuildDraftFromPublished(
    setup: MenuDriveSetup,
    now = new Date(),
  ): Promise<{ draft: DraftMenu; draftFile: DriveFileMetadata }> {
    const published = publicMenuSchema.parse(
      await this.drive.downloadJson(setup.publishedMenuFileId),
    );
    if (
      published.items.length === 0 ||
      isPristineBundledSampleMenu(published)
    ) {
      throw new DriveError("configuration", {
        message:
          "The published menu holds no recoverable content beyond the sample.",
      });
    }

    /*
      The caller decided to recover from what it read earlier; by now another
      tab may have saved real work. Re-checking here — and carrying the token
      read alongside it into the write below — means recovery can only ever
      replace a draft that is still the untouched sample.
    */
    const currentDraftFile = await this.requireManagedFile(
      setup.draftMenuFileId,
      "draft",
    );
    const currentDraft = menuDraftSchema.parse(
      await this.drive.downloadJson(setup.draftMenuFileId),
    );
    if (!isPristineBundledSampleMenu(currentDraft)) {
      throw new DriveError("conflict", {
        status: 409,
        message:
          "The saved draft is no longer the sample menu, so nothing was replaced.",
      });
    }

    /*
      One listing per folder instead of one lookup per entry: recovery of a
      hundred-item menu costs two requests here rather than a hundred.
    */
    const privateNameIndex = new Map<ImageFolderKind, Map<string, string>>();
    const indexPrivateFolder = async (kind: ImageFolderKind) => {
      const index = new Map<string, string>();
      try {
        for (const child of await this.drive.listChildren(
          setup.imageFolderIds[kind],
        )) {
          if (isManaged(child, "image") && IMAGE_MIME_TYPES.has(child.mimeType)) {
            index.set(child.name, child.id);
          }
        }
      } catch {
        // Recovery must not fail over image lookups; unmatched entries keep
        // their public copies, which still render and publish cleanly.
      }
      privateNameIndex.set(kind, index);
    };
    await Promise.all([
      indexPrivateFolder("categories"),
      indexPrivateFolder("items"),
    ]);

    const findPrivateImage = async (
      kind: ImageFolderKind,
      name: Readonly<Record<string, string>>,
      publicFileId: string,
    ): Promise<string> => {
      const candidate =
        name.en?.trim() || Object.values(name).find((value) => value.trim());
      if (!candidate) return publicFileId;
      return (
        privateNameIndex
          .get(kind)
          ?.get(safeImageName(candidate, "image/webp")) ?? publicFileId
      );
    };

    // One Drive query per image; chunked so a hundred-item recovery takes a
    // few concurrent batches rather than a hundred sequential round-trips.
    const remapChunked = async <
      T extends { imageFileId?: string | null; name: Record<string, string> },
    >(
      entries: readonly T[],
      kind: ImageFolderKind,
    ): Promise<T[]> => {
      const CHUNK = 5;
      const result: T[] = [];
      for (let index = 0; index < entries.length; index += CHUNK) {
        result.push(
          ...(await Promise.all(
            entries.slice(index, index + CHUNK).map(async (entry) => ({
              ...entry,
              imageFileId: entry.imageFileId
                ? await findPrivateImage(kind, entry.name, entry.imageFileId)
                : entry.imageFileId,
            })),
          )),
        );
      }
      return result;
    };

    const base = createDraftFromPublic(published, now);
    const categories = await remapChunked(base.categories, "categories");
    const items = await remapChunked(base.items, "items");

    const draft = menuDraftSchema.parse({
      ...base,
      categories,
      items,
      revision: published.revision,
      publishedAt: published.publishedAt,
    });
    const draftFile = await this.saveDraft(setup.draftMenuFileId, draft, {
      now,
      // Fails rather than clobbers if anything wrote while the images above
      // were being remapped.
      expectedEtag: driveVersionToken(currentDraftFile),
    });
    return { draft, draftFile };
  }

  async publishDraft(
    setup: MenuDriveSetup,
    input?: unknown,
    options: PublishDraftOptions = {},
  ): Promise<PublishDraftResult> {
    const { settingsFileId, ...settingsInput } = setup;
    const parsedSettings = menuDriveSettingsSchema.parse(settingsInput);
    if (
      !parsedSettings.publishedMenuFolderId ||
      !parsedSettings.publishedAssetsFolderId ||
      !parsedSettings.publishedManifestFileId
    ) {
      throw new DriveError("configuration", {
        message:
          "The public menu folder has not been created yet. Open Settings and create the Drive workspace first.",
      });
    }
    const parsedSetup: MenuDriveSetup = {
      ...parsedSettings,
      publishedMenuFolderId: parsedSettings.publishedMenuFolderId,
      publishedAssetsFolderId: parsedSettings.publishedAssetsFolderId,
      publishedManifestFileId: parsedSettings.publishedManifestFileId,
      settingsFileId,
    };
    const graph = await this.validateSetupGraph(parsedSetup);
    this.assertExpectedEtag(
      graph.draft,
      options.expectedDraftEtag,
      "draft",
    );
    this.assertExpectedEtag(
      graph.published,
      options.expectedPublishedEtag,
      "published menu",
    );

    const draft = menuDraftSchema.parse(
      input ??
        (await this.drive.downloadJson(parsedSetup.draftMenuFileId)),
    );
    const now = options.now ?? new Date();

    let previous: PublicMenu;
    try {
      previous = publicMenuSchema.parse(
        await this.drive.downloadJson(parsedSetup.publishedMenuFileId),
      );
    } catch (cause) {
      throw new DriveError("invalid_response", {
        message: "The published menu JSON is invalid.",
        cause,
      });
    }

    const nextRevision = Math.max(1, previous.revision + 1);
    const published = sanitizeMenuForPublic(draft, {
      revision: nextRevision,
      publishedAt: now,
    });
    const previousPublicAssetIds = getPublishedImageFileIds(previous);
    const updatedDraft = menuDraftSchema.parse({
      ...draft,
      revision: published.revision,
      publishedAt: published.publishedAt,
      updatedAt: now.toISOString(),
    });

    // Copy every referenced image into the public folder before the commit, so
    // a failure here leaves the live menu untouched.
    const projection = await this.projectPublicMenuAssets(
      published,
      {
        imageFolderIds: parsedSetup.imageFolderIds,
        publishedAssetsFolderId: parsedSetup.publishedAssetsFolderId,
      },
      parsedSetup.publicAssetProjectionCache,
    );
    const menuBytes = jsonBytes(projection.menu);

    let publishedFile: DriveFileMetadata;
    try {
      publishedFile = await this.drive.updateJsonFile(
        parsedSetup.publishedMenuFileId,
        projection.menu,
        {
          expectedEtag: this.ifMatchEtag(
            graph.published,
            options.expectedPublishedEtag,
          ),
        },
      );
    } catch (error) {
      await Promise.allSettled(
        projection.createdFileIds.map((fileId) =>
          this.drive.trashFile(fileId),
        ),
      );
      throw error;
    }

    // The published-menu.json write above is the canonical commit point.
    // Everything below is recoverable maintenance and must not report that
    // publish failed.
    const warnings: PublishDraftWarning[] = [];

    let manifestFile: DriveFileMetadata | undefined;
    let manifestSynchronized = false;
    try {
      manifestFile = await this.drive.updateJsonFile(
        parsedSetup.publishedManifestFileId,
        this.buildPublicFolderManifest(
          projection.menu,
          menuBytes,
          publishedFile,
          projection.assets,
        ),
        { expectedEtag: graph.manifest.etag },
      );
      manifestSynchronized = true;
    } catch {
      warnings.push({
        code: "MANIFEST_SYNC_PENDING",
        message:
          "The menu is live, but its integrity manifest still needs synchronization.",
      });
    }

    // Public copies the new revision no longer references are retired; the
    // private originals they were copied from go back to being private.
    const retainedAssetIds = new Set(
      projection.assets.map((asset) => asset.file.id),
    );
    const trashQueue = new Set([
      ...parsedSetup.pendingTrashFileIds,
      ...[...previousPublicAssetIds].filter(
        (fileId) => !retainedAssetIds.has(fileId),
      ),
    ]);
    const unresolvedTrash = await this.trashManagedFiles(trashQueue, {
      publicAssetsFolderId: parsedSetup.publishedAssetsFolderId,
    });
    if (unresolvedTrash.length > 0) {
      warnings.push({
        code: "PUBLIC_ASSET_RETIREMENT_PENDING",
        message:
          "The menu is live, but some retired public image copies still need removal.",
      });
    }

    /*
      The permission sweep covers sources that were copied this round or that
      the persisted memo does not vouch for — everything else was swept by the
      publish that copied it. Re-walking a hundred untouched files added
      hundreds of sequential Drive calls to every publish.
    */
    const cleanupQueue = new Set([
      ...parsedSetup.pendingAssetCleanupFileIds,
      ...projection.sweepSourceFileIds,
    ]);
    const unresolvedCleanup = await this.makeAssetsPrivate(
      cleanupQueue,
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
        {
          reconciledFileIds: cleanupQueue,
          unresolvedFileIds: unresolvedCleanup,
          pendingTrashFileIds: unresolvedTrash,
          pendingManifestSync: !manifestSynchronized,
          projectionCache: projection.projectionCache,
        },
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
        {
          expectedEtag: this.ifMatchEtag(
            graph.draft,
            options.expectedDraftEtag,
          ),
        },
      );
    } catch {
      warnings.push({
        code: "DRAFT_SYNC_PENDING",
        message:
          "The menu is live, but the private draft changed concurrently and was not overwritten.",
      });
    }

    // Settled tokens only: the caller sends these straight back as the next
    // publish's preconditions.
    const [settledPublished, settledManifest, settledDraft] = await Promise.all([
      settledVersionToken(this.drive, publishedFile),
      manifestFile
        ? settledVersionToken(this.drive, manifestFile)
        : Promise.resolve(undefined),
      draftFile
        ? settledVersionToken(this.drive, draftFile)
        : Promise.resolve(undefined),
    ]);

    return {
      menu: projection.menu,
      publishedFile: settledPublished,
      manifestFile: settledManifest,
      manifestSynchronized,
      draftFile: settledDraft,
      draftSynchronized: Boolean(draftFile),
      warnings,
      pendingAssetCleanupFileIds: unresolvedCleanup,
      pendingTrashFileIds: unresolvedTrash,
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
    setup?: ManagedImageContext,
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
    setup?: ManagedImageContext,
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
    const { settingsFileId: _settingsFileId, ...settingsInput } = setup;
    void _settingsFileId;
    const parsed = menuDriveSettingsSchema.parse(settingsInput);
    return this.requireManagedImage(
      { imageFolderIds: parsed.imageFolderIds },
      fileId,
    );
  }

  private async requireManagedImage(
    setup: ManagedImageContext,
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
    this.assertExpectedVersion(file, expectedEtag, label);
  }

  /**
   * Drive honors `If-Match` only for a real ETag, and omits ETags from metadata
   * responses. Callers therefore usually hold a `version` token, so the header
   * is sent only when their token is this file's current ETag; the version
   * comparison in {@link assertExpectedVersion} already rejected stale writes.
   */
  private ifMatchEtag(
    file: DriveFileMetadata,
    expectedToken: string | undefined,
  ): string | undefined {
    return file.etag && file.etag === expectedToken ? file.etag : undefined;
  }

  /**
   * Optimistic-concurrency guard for callers that hold a Drive `version`
   * instead of an ETag. Unlike {@link assertExpectedEtag} the expected token is
   * already known to be present, so only drift is reported.
   */
  private assertExpectedVersion(
    file: DriveFileMetadata,
    expectedVersion: string,
    label: string,
  ): void {
    const currentVersion = driveVersionToken(file);
    if (!currentVersion) {
      throw new DriveError("invalid_response", {
        message: `Google Drive did not return a version identifier for the ${label}.`,
      });
    }
    if (currentVersion !== expectedVersion) {
      throw new DriveError("conflict", {
        status: 412,
        message: `The ${label} changed since it was loaded.`,
      });
    }
  }

  /**
   * Fails closed: the private app folder must never keep an "anyone" grant, so
   * a permission that cannot be removed aborts the caller.
   */
  private async removeAnyonePermissions(fileId: string): Promise<void> {
    const permissions = await this.drive.listPermissions(fileId);
    await Promise.all(
      permissions
        .filter((permission) => permission.type === "anyone")
        .map((permission) =>
          this.drive.deletePermission(fileId, permission.id),
        ),
    );
  }

  /**
   * Best-effort removal of specific grants. Used for legacy per-file sharing
   * that the public folder now supersedes; a failure is retried by the next
   * setup rather than failing an otherwise healthy request.
   */
  private async deletePermissionIds(
    fileId: string,
    permissionIds: Iterable<string>,
  ): Promise<void> {
    await Promise.allSettled(
      [...new Set(permissionIds)].map((permissionId) =>
        this.drive.deletePermission(fileId, permissionId),
      ),
    );
  }

  /**
   * Trashes retired public asset copies (and the superseded legacy ZIP).
   * Returns the IDs that still need another attempt; anything that is not a
   * managed, retirable file is dropped so the queue cannot grow forever.
   */
  private async trashManagedFiles(
    fileIds: Iterable<string>,
    options: {
      publicAssetsFolderId: string;
      allowLegacyZip?: boolean;
    },
  ): Promise<string[]> {
    const unresolved: string[] = [];

    for (const fileId of new Set(fileIds)) {
      let file: DriveFileMetadata;
      try {
        file = await this.drive.getFile(fileId);
      } catch (error) {
        if (error instanceof DriveError && error.code === "not_found") {
          continue;
        }
        unresolved.push(fileId);
        continue;
      }

      if (file.trashed === true) continue;

      const role = file.appProperties.role;
      const retirable =
        isManaged(file) &&
        ((role === "public-asset" &&
          file.parents.includes(options.publicAssetsFolderId)) ||
          (options.allowLegacyZip === true && role === "published-zip"));
      if (!retirable) continue;

      try {
        await this.drive.trashFile(fileId);
      } catch {
        unresolved.push(fileId);
      }
    }

    return unresolved.sort();
  }

  /**
   * Describes the public folder for readers that only have an API key: the
   * menu JSON first, then every asset it references, each pinned by size and
   * SHA-256 so a reader can detect a partially replicated publish.
   */
  private buildPublicFolderManifest(
    menu: PublicMenu,
    menuBytes: Uint8Array,
    publishedFile: DriveFileMetadata,
    assets: readonly PublicAssetRecord[],
  ): PublishedMenuFolderManifest {
    const menuSha256 = sha256(menuBytes);
    const assetEntries = assets
      .map((asset) => ({
        path: asset.path,
        fileId: asset.file.id,
        ...(asset.file.resourceKey
          ? { resourceKey: asset.file.resourceKey }
          : {}),
        mimeType: asset.mimeType,
        size: asset.size,
        sha256: asset.sha256,
      }))
      .sort(compareManifestEntries);

    return publishedMenuFolderManifestSchema.parse({
      schemaVersion: 1,
      format: "cafe-digital-menu-folder-publish",
      revision: menu.revision,
      publishedAt: menu.publishedAt,
      menuPath: "published-menu.json",
      menuSha256,
      files: [
        {
          path: "published-menu.json",
          fileId: publishedFile.id,
          ...(publishedFile.resourceKey
            ? { resourceKey: publishedFile.resourceKey }
            : {}),
          mimeType: DRIVE_JSON_MIME_TYPE,
          size: menuBytes.byteLength,
          sha256: menuSha256,
        },
        ...assetEntries,
      ],
    });
  }

  /**
   * Copies every image the public menu references out of the private image
   * folders and into the public assets folder, then rewrites the menu to point
   * at those copies.
   *
   * Copies are content addressed by SHA-256, which makes a republish idempotent
   * (an unchanged image resolves to the existing copy instead of uploading a
   * duplicate) and keeps the private originals private — only the copies live
   * under the anyone-readable folder.
   */
  private async projectPublicMenuAssets(
    menu: PublicMenu,
    context: AssetFolderContext,
    previousCache: PublicAssetProjectionCache = {},
  ): Promise<PublicMenuProjection> {
    const parsedMenu = publicMenuSchema.parse(menu);
    const referencedFileIds = [...getPublishedImageFileIds(parsedMenu)];
    if (referencedFileIds.length > MAX_PUBLIC_ASSET_COUNT) {
      throw new DriveError("quota_exceeded", {
        message: "The published menu references too many images.",
      });
    }

    const privateFolderIds = new Set(Object.values(context.imageFolderIds));
    const createdFileIds: string[] = [];

    /*
      One listing per managed folder replaces a metadata read per referenced
      image: with the md5 memo this makes republishing an unchanged menu cost a
      handful of requests regardless of how many photos it has. The listings
      are also the authority on which public copies exist, so no per-copy
      lookups are needed either.
    */
    const folderIds = [
      ...new Set([
        ...Object.values(context.imageFolderIds),
        context.publishedAssetsFolderId,
      ]),
    ];
    const listings =
      referencedFileIds.length === 0
        ? []
        : await Promise.all(
            folderIds.map(
              async (folderId) =>
                [folderId, await this.drive.listChildren(folderId)] as const,
            ),
          );
    const metaById = new Map<string, DriveFileMetadata>();
    const copiesByName = new Map<string, DriveFileMetadata>();
    for (const [folderId, children] of listings) {
      for (const child of children) {
        metaById.set(child.id, child);
        if (
          folderId === context.publishedAssetsFolderId &&
          isManaged(child, "public-asset")
        ) {
          copiesByName.set(child.name, child);
        }
      }
    }

    /*
      Identical bytes may be referenced by several sources; resolving the
      public copy through a per-name memo means concurrent projections of the
      same content share one resolution and can never upload the same copy
      twice.
    */
    const copyByName = new Map<
      string,
      Promise<{ file: DriveFileMetadata; created: boolean }>
    >();
    const resolvePublicCopy = (
      name: string,
      mimeType: PublicAssetRecord["mimeType"],
      getBytes: () => Promise<Uint8Array>,
    ) => {
      let pending = copyByName.get(name);
      if (!pending) {
        pending = (async () => {
          const listed = copiesByName.get(name);
          if (listed) {
            return { file: listed, created: false };
          }
          const uploaded = await this.drive.uploadFile({
            name,
            parentId: context.publishedAssetsFolderId,
            mimeType,
            bytes: await getBytes(),
            appProperties: roleProperties("public-asset"),
          });
          createdFileIds.push(uploaded.id);
          return { file: uploaded, created: true };
        })();
        copyByName.set(name, pending);
      }
      return pending;
    };

    type ProjectedRef = {
      sourceId: string;
      sourceMd5?: string;
      publicFile: DriveFileMetadata;
      mimeType: PublicAssetRecord["mimeType"];
      size: number;
      digest: string;
      isPrivateOriginal: boolean;
      created: boolean;
    };

    const projectOne = async (fileId: string): Promise<ProjectedRef> => {
      // The listings cover every folder a legal reference can live in, so a
      // hit needs no further metadata request; the per-file fallback keeps the
      // precise not-found/forbidden behaviour for anything else.
      const listed = metaById.get(fileId);
      if (listed && !isManaged(listed)) {
        throw new DriveError("forbidden", {
          message: "The selected file is not managed by this application.",
        });
      }
      const file = listed ?? (await this.requireManagedFile(fileId));
      const isPublicCopy =
        file.appProperties.role === "public-asset" &&
        file.parents.includes(context.publishedAssetsFolderId);
      const isPrivateOriginal =
        file.appProperties.role === "image" &&
        file.parents.some((parentId) => privateFolderIds.has(parentId));

      if (!isPublicCopy && !isPrivateOriginal) {
        throw new DriveError("forbidden", {
          message:
            "The published menu references an image outside this menu's managed folders.",
        });
      }
      if (!IMAGE_MIME_TYPES.has(file.mimeType)) {
        throw new DriveError("unsupported_media", {
          message: "A referenced menu image is not a supported image.",
        });
      }

      /*
        Fast path: Drive reports the source's md5Checksum in metadata, so when
        it matches the memo from the previous publish the bytes are provably
        unchanged and need not be downloaded to know their sha256, size, or
        public copy. This is what makes republishing a text edit take seconds
        instead of re-transferring every photo on the menu.
      */
      const cached = previousCache[fileId];
      const cacheHit =
        cached !== undefined &&
        file.md5Checksum !== undefined &&
        cached.md5 === file.md5Checksum;

      if (cacheHit && isPublicCopy) {
        return {
          sourceId: fileId,
          sourceMd5: file.md5Checksum,
          publicFile: file,
          mimeType: cached.mimeType,
          size: cached.size,
          digest: cached.sha256,
          isPrivateOriginal: false,
          created: false,
        };
      }
      if (cacheHit && isPrivateOriginal) {
        /*
          The fast path is only taken when the listed copy itself corroborates
          the memo: a public copy is byte-identical to its source, so their
          md5Checksums must agree. A vanished or contradicting copy falls
          through to the slow path below, which hashes the bytes it actually
          uploads — uploading under a remembered name without hashing could
          publish content whose name and manifest entry lie about its hash.
        */
        const name = `${cached.sha256}${extensionForMimeType(cached.mimeType)}`;
        const listedCopy = copiesByName.get(name);
        const corroborated =
          listedCopy !== undefined &&
          (listedCopy.md5Checksum === undefined ||
            listedCopy.md5Checksum === file.md5Checksum);
        if (corroborated) {
          return {
            sourceId: fileId,
            sourceMd5: file.md5Checksum,
            publicFile: listedCopy,
            mimeType: cached.mimeType,
            size: cached.size,
            digest: cached.sha256,
            isPrivateOriginal: true,
            created: false,
          };
        }
      }

      const download = await this.drive.downloadFile(fileId);
      const mimeType = detectImageMimeType(download.bytes);
      if (!mimeType) {
        throw new DriveError("unsupported_media", {
          message: "A referenced menu image is not a supported image.",
        });
      }
      const digest = sha256(download.bytes);
      const size = download.bytes.byteLength;

      if (isPublicCopy) {
        return {
          sourceId: fileId,
          sourceMd5: file.md5Checksum,
          publicFile: file,
          mimeType,
          size,
          digest,
          isPrivateOriginal: false,
          created: false,
        };
      }

      const name = `${digest}${extensionForMimeType(mimeType)}`;
      const copy = await resolvePublicCopy(name, mimeType, async () =>
        download.bytes,
      );
      return {
        sourceId: fileId,
        sourceMd5: file.md5Checksum,
        publicFile: copy.file,
        mimeType,
        size,
        digest,
        isPrivateOriginal: true,
        created: copy.created,
      };
    };

    const projected: ProjectedRef[] = [];
    // Bounded parallelism: enough to hide round-trip latency, small enough
    // to stay under Drive's per-user rate limits with the adapter's retries.
    const CHUNK = 6;
    for (let index = 0; index < referencedFileIds.length; index += CHUNK) {
      /*
        allSettled, not all: a sibling's upload may still be in flight when one
        item fails, and its copy id is only recorded after the upload resolves.
        Trashing on the first rejection would run the cleanup pass before that
        id exists, stranding an anyone-readable copy of a private image that no
        later publish would ever retire. Waiting for the whole chunk (each item
        awaits its own copy resolution) guarantees the cleanup sees every id.
      */
      const settled = await Promise.allSettled(
        referencedFileIds.slice(index, index + CHUNK).map(projectOne),
      );
      const failure = settled.find(
        (result): result is PromiseRejectedResult =>
          result.status === "rejected",
      );
      if (failure) {
        await Promise.allSettled([...copyByName.values()]);
        await Promise.allSettled(
          createdFileIds.map((createdId) => this.drive.trashFile(createdId)),
        );
        throw failure.reason;
      }
      for (const result of settled) {
        if (result.status === "fulfilled") projected.push(result.value);
      }
    }

    const assetsByPublicId = new Map<string, PublicAssetRecord>();
    const replacements = new Map<string, string>();
    const privateSourceFileIds = new Set<string>();
    const sweepSourceFileIds = new Set<string>();
    const projectionCache: PublicAssetProjectionCache = {};
    let totalBytes = 0;

    for (const ref of projected) {
      replacements.set(ref.sourceId, ref.publicFile.id);
      if (ref.isPrivateOriginal) privateSourceFileIds.add(ref.sourceId);
      if (
        ref.isPrivateOriginal &&
        (ref.created || previousCache[ref.sourceId] === undefined)
      ) {
        sweepSourceFileIds.add(ref.sourceId);
      }
      if (ref.sourceMd5) {
        projectionCache[ref.sourceId] = {
          md5: ref.sourceMd5,
          publicFileId: ref.publicFile.id,
          sha256: ref.digest,
          size: ref.size,
          mimeType: ref.mimeType,
        };
      }
      if (!assetsByPublicId.has(ref.publicFile.id)) {
        totalBytes += ref.size;
        if (totalBytes > MAX_PUBLIC_ASSET_TOTAL_BYTES) {
          await Promise.allSettled(
            createdFileIds.map((createdId) => this.drive.trashFile(createdId)),
          );
          throw new DriveError("quota_exceeded", {
            message: "The published menu images exceed the size budget.",
          });
        }
        assetsByPublicId.set(ref.publicFile.id, {
          file: ref.publicFile,
          path: `assets/${ref.publicFile.name}`,
          mimeType: ref.mimeType,
          size: ref.size,
          sha256: ref.digest,
        });
      }
    }

    return {
      menu: remapPublicMenuAssets(parsedMenu, replacements),
      assets: [...assetsByPublicId.values()],
      createdFileIds,
      privateSourceFileIds: [...privateSourceFileIds],
      sweepSourceFileIds: [...sweepSourceFileIds],
      projectionCache,
    };
  }

  private async persistAssetCleanupQueue(
    setup: MenuDriveSetup,
    state: {
      reconciledFileIds: Iterable<string>;
      unresolvedFileIds: Iterable<string>;
      pendingTrashFileIds: Iterable<string>;
      pendingManifestSync: boolean;
      projectionCache?: PublicAssetProjectionCache;
    },
    now: Date,
  ): Promise<void> {
    const reconciled = new Set(state.reconciledFileIds);
    const unresolved = new Set(state.unresolvedFileIds);
    const pendingTrashFileIds = [...new Set(state.pendingTrashFileIds)].sort();
    let lastConflict: unknown;

    const sameIds = (left: readonly string[], right: readonly string[]) =>
      left.length === right.length &&
      left.every((fileId, index) => fileId === right[index]);

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const metadata = await this.requireManagedFile(
        setup.settingsFileId,
        "settings",
      );
      const settingsVersion = driveVersionToken(metadata);
      if (!settingsVersion) {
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
      const nextProjectionCache =
        state.projectionCache ?? current.publicAssetProjectionCache;
      const unchanged =
        sameIds(
          pendingAssetCleanupFileIds,
          [...current.pendingAssetCleanupFileIds].sort(),
        ) &&
        sameIds(
          pendingTrashFileIds,
          [...current.pendingTrashFileIds].sort(),
        ) &&
        state.pendingManifestSync === current.pendingManifestSync &&
        JSON.stringify(nextProjectionCache) ===
          JSON.stringify(current.publicAssetProjectionCache);
      if (unchanged) return;

      try {
        await this.drive.updateJsonFile(
          setup.settingsFileId,
          {
            ...current,
            pendingAssetCleanupFileIds,
            pendingTrashFileIds,
            pendingManifestSync: state.pendingManifestSync,
            publicAssetProjectionCache: nextProjectionCache,
            updatedAt: now.toISOString(),
          },
          { expectedEtag: this.ifMatchEtag(metadata, settingsVersion) },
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
    manifest: DriveFileMetadata;
  }> {
    const [
      root,
      settings,
      draft,
      publicRoot,
      publicAssets,
      published,
      manifest,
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
      this.requireManagedFile(
        setup.publishedMenuFolderId,
        "public-root",
      ),
      this.requireManagedFile(
        setup.publishedAssetsFolderId,
        "public-assets",
      ),
      this.requireManagedFile(setup.publishedMenuFileId, "published"),
      this.requireManagedFile(
        setup.publishedManifestFileId,
        "public-manifest",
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
      publicRoot.mimeType === DRIVE_FOLDER_MIME_TYPE &&
      publicAssets.mimeType === DRIVE_FOLDER_MIME_TYPE &&
      published.mimeType === DRIVE_JSON_MIME_TYPE &&
      manifest.mimeType === DRIVE_JSON_MIME_TYPE &&
      imageRoot.mimeType === DRIVE_FOLDER_MIME_TYPE &&
      logo.mimeType === DRIVE_FOLDER_MIME_TYPE &&
      cover.mimeType === DRIVE_FOLDER_MIME_TYPE &&
      categories.mimeType === DRIVE_FOLDER_MIME_TYPE &&
      items.mimeType === DRIVE_FOLDER_MIME_TYPE &&
      hasParent(settings, root) &&
      hasParent(draft, root) &&
      hasParent(publicRoot, root) &&
      hasParent(publicAssets, publicRoot) &&
      hasParent(published, publicRoot) &&
      hasParent(manifest, publicRoot) &&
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
    return { draft, published, manifest };
  }
}

export const imageUploadLimits = {
  maxBytes: MAX_IMAGE_BYTES,
  mimeTypes: [...IMAGE_MIME_TYPES],
} as const;
