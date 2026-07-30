/** Server-only: never import this module from a Client Component. */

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

const APP_KEY = "cafeDigitalMenu";
const APP_VALUE = "v1";
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const roleProperties = (role: string): Record<string, string> => ({
  [APP_KEY]: APP_VALUE,
  role,
});

export interface PublishDraftOptions {
  expectedDraftEtag?: string;
  expectedPublishedEtag?: string;
  now?: Date;
}

export interface PublishDraftResult {
  menu: PublicMenu;
  publishedFile: DriveFileMetadata;
  draftFile: DriveFileMetadata;
}

export interface UploadMenuImageInput {
  kind: ImageFolderKind;
  name: string;
  mimeType: string;
  bytes: Uint8Array;
}

function isManaged(
  file: DriveFileMetadata,
  expectedRole?: string,
): boolean {
  return (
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
      parsed.rootFolderId !== root.id ||
      !settings.parents.includes(root.id)
    ) {
      throw new DriveError("forbidden", {
        message: "The Google Drive menu settings are not in the app folder.",
      });
    }
    return { ...parsed, settingsFileId: settings.id };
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
    if (existing) return existing;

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
    if (existing) return { file: existing, created: false };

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

    const draftResult = await this.ensureJsonFile(
      "draft-menu.json",
      "draft",
      root.id,
      draft,
    );
    const publishedResult = await this.ensureJsonFile(
      "published-menu.json",
      "published",
      root.id,
      initialPublic,
    );
    await this.drive.setAnyoneReader(publishedResult.file.id);

    const settings: MenuDriveSettings = {
      schemaVersion: 1,
      rootFolderId: root.id,
      draftMenuFileId: draftResult.file.id,
      publishedMenuFileId: publishedResult.file.id,
      imageRootFolderId: imageRoot.id,
      imageFolderIds: {
        logo: imageFolders.logo.id,
        cover: imageFolders.cover.id,
        categories: imageFolders.categories.id,
        items: imageFolders.items.id,
      },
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
        createdAt = menuDriveSettingsSchema.parse(
          await this.drive.downloadJson(settingsResult.file.id),
        ).createdAt;
      } catch {
        // Repair malformed legacy settings while preserving the stable files.
      }
      settings.createdAt = createdAt;
      await this.drive.updateJsonFile(settingsResult.file.id, settings);
    }

    return {
      ...menuDriveSettingsSchema.parse(settings),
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
    return setup;
  }

  async loadDraft(draftFileId: string): Promise<DraftMenu> {
    await this.requireManagedFile(draftFileId, "draft");
    return menuDraftSchema.parse(await this.drive.downloadJson(draftFileId));
  }

  async saveDraft(
    draftFileId: string,
    input: unknown,
    options: { expectedEtag?: string; now?: Date } = {},
  ): Promise<DriveFileMetadata> {
    await this.requireManagedFile(draftFileId, "draft");
    const now = options.now ?? new Date();
    const draft = menuDraftSchema.parse({
      ...(typeof input === "object" && input !== null ? input : {}),
      updatedAt: now.toISOString(),
    });
    return this.drive.updateJsonFile(draftFileId, draft, {
      expectedEtag: options.expectedEtag,
    });
  }

  async publishDraft(
    setup: MenuDriveSetup,
    input?: unknown,
    options: PublishDraftOptions = {},
  ): Promise<PublishDraftResult> {
    const { settingsFileId, ...settingsInput } = setup;
    const parsedSetup = {
      ...menuDriveSettingsSchema.parse(settingsInput),
      settingsFileId,
    };
    await this.validateSetupGraph(parsedSetup);

    const draft = menuDraftSchema.parse(
      input ??
        (await this.drive.downloadJson(parsedSetup.draftMenuFileId)),
    );
    const now = options.now ?? new Date();

    let previous: PublicMenu | undefined;
    try {
      previous = publicMenuSchema.parse(
        await this.drive.downloadJson(parsedSetup.publishedMenuFileId),
      );
    } catch {
      previous = undefined;
    }

    const nextRevision = Math.max(
      1,
      (previous?.revision ?? draft.revision) + 1,
    );
    const published = sanitizeMenuForPublic(draft, {
      revision: nextRevision,
      publishedAt: now,
    });
    const nextImageIds = getPublishedImageFileIds(published);
    const previousImageIds = previous
      ? getPublishedImageFileIds(previous)
      : new Set<string>();

    await this.drive.setAnyoneReader(parsedSetup.publishedMenuFileId);
    const { newlyGranted: newlyPublic } =
      await this.grantAssetsPublic(nextImageIds);
    let publishedFile: DriveFileMetadata;
    try {
      publishedFile = await this.drive.updateJsonFile(
        parsedSetup.publishedMenuFileId,
        published,
        { expectedEtag: options.expectedPublishedEtag },
      );
    } catch (error) {
      await Promise.allSettled(
        newlyPublic.map(({ fileId, permissionId }) =>
          this.drive.deletePermission(fileId, permissionId),
        ),
      );
      throw error;
    }
    const noLongerPublished = [...previousImageIds].filter(
      (fileId) => !nextImageIds.has(fileId),
    );
    await this.makeAssetsPrivate(noLongerPublished);

    const updatedDraft = menuDraftSchema.parse({
      ...draft,
      revision: published.revision,
      publishedAt: published.publishedAt,
      updatedAt: now.toISOString(),
    });
    const draftFile = await this.drive.updateJsonFile(
      parsedSetup.draftMenuFileId,
      updatedDraft,
      { expectedEtag: options.expectedDraftEtag },
    );

    return { menu: published, publishedFile, draftFile };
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
        const file = await this.requireManagedFile(fileId, "image");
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

  async makeAssetsPrivate(fileIds: Iterable<string>): Promise<void> {
    for (const fileId of new Set(fileIds)) {
      let file: DriveFileMetadata;
      try {
        file = await this.requireManagedFile(fileId, "image");
      } catch (error) {
        if (
          error instanceof DriveError &&
          (error.code === "not_found" || error.code === "forbidden")
        ) {
          continue;
        }
        throw error;
      }
      if (!IMAGE_MIME_TYPES.has(file.mimeType)) continue;
      const permissions = await this.drive.listPermissions(fileId);
      await Promise.all(
        permissions
          .filter((permission) => permission.type === "anyone")
          .map((permission) =>
            this.drive.deletePermission(fileId, permission.id),
          ),
      );
    }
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

  private async validateSetupGraph(
    setup: MenuDriveSetup,
    settingsFile?: DriveFileMetadata,
  ): Promise<void> {
    const [
      root,
      settings,
      draft,
      published,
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
      imageRoot.mimeType === DRIVE_FOLDER_MIME_TYPE &&
      logo.mimeType === DRIVE_FOLDER_MIME_TYPE &&
      cover.mimeType === DRIVE_FOLDER_MIME_TYPE &&
      categories.mimeType === DRIVE_FOLDER_MIME_TYPE &&
      items.mimeType === DRIVE_FOLDER_MIME_TYPE &&
      hasParent(settings, root) &&
      hasParent(draft, root) &&
      hasParent(published, root) &&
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
  }
}

export const imageUploadLimits = {
  maxBytes: MAX_IMAGE_BYTES,
  mimeTypes: [...IMAGE_MIME_TYPES],
} as const;
