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
    imageRootFolderId: driveFileIdSchema,
    imageFolderIds: z
      .object({
        logo: driveFileIdSchema,
        cover: driveFileIdSchema,
        categories: driveFileIdSchema,
        items: driveFileIdSchema,
      })
      .strict(),
    createdAt: z.string().datetime({ offset: true }),
    updatedAt: z.string().datetime({ offset: true }),
  })
  .strict();

export type MenuDriveSettings = z.infer<typeof menuDriveSettingsSchema>;

export interface MenuDriveSetup extends MenuDriveSettings {
  settingsFileId: string;
}

