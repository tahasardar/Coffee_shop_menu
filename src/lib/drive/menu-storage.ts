import { z } from "zod";

import { driveFileIdSchema } from "@/lib/menu/schemas";

export const imageFolderKindSchema = z.enum([
  "logo",
  "cover",
  "categories",
  "items",
]);

export type ImageFolderKind = z.infer<typeof imageFolderKindSchema>;

export const menuDriveSettingsSchema = z
  .object({
    schemaVersion: z.literal(1),
    rootFolderId: driveFileIdSchema,
    draftMenuFileId: driveFileIdSchema,
    publishedMenuFileId: driveFileIdSchema,
    publishedMenuZipFileId: driveFileIdSchema.optional(),
    publishedMenuFolderId: driveFileIdSchema.optional(),
    publishedAssetsFolderId: driveFileIdSchema.optional(),
    publishedManifestFileId: driveFileIdSchema.optional(),
    imageRootFolderId: driveFileIdSchema,
    imageFolderIds: z
      .object({
        logo: driveFileIdSchema,
        cover: driveFileIdSchema,
        categories: driveFileIdSchema,
        items: driveFileIdSchema,
      })
      .strict(),
    pendingAssetCleanupFileIds: z
      .array(driveFileIdSchema)
      .max(5_000)
      .default([]),
    pendingPublishedJsonSync: z.boolean().default(false),
    pendingTrashFileIds: z
      .array(driveFileIdSchema)
      .max(5_000)
      .default([]),
    pendingManifestSync: z.boolean().default(false),
    /**
     * Publish-time memo of each referenced image's public projection, keyed by
     * the referenced (source) file ID. While a source's Drive md5Checksum still
     * matches, its bytes need not be downloaded again to know the public copy's
     * name, hash and size — which is what makes republishing a small text edit
     * fast. Rebuilt on every publish, so stale entries never accumulate.
     */
    publicAssetProjectionCache: z
      .record(
        driveFileIdSchema,
        z
          .object({
            md5: z.string().min(1).max(128),
            publicFileId: driveFileIdSchema,
            sha256: z.string().regex(/^[0-9a-f]{64}$/),
            size: z.number().int().min(1),
            mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
          })
          .strict(),
      )
      .default({}),
    createdAt: z.string().datetime({ offset: true }),
    updatedAt: z.string().datetime({ offset: true }),
  })
  .strict();

export type MenuDriveSettings = z.infer<typeof menuDriveSettingsSchema>;

export interface MenuDriveSetup extends MenuDriveSettings {
  settingsFileId: string;
  publishedMenuFolderId: string;
  publishedAssetsFolderId: string;
  publishedManifestFileId: string;
}
