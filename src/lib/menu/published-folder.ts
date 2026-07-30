import "server-only";

import { createHash } from "node:crypto";

import { z } from "zod";

import {
  driveFileIdPattern,
  driveResourceKeyPattern,
} from "@/lib/drive/file-id";

import { getPublishedImageFileIds } from "./sanitize";
import { publicMenuSchema } from "./schemas";
import type { PublicMenu } from "./types";

export const MAX_PUBLIC_FOLDER_LIST_BYTES = 64 * 1024;
export const MAX_PUBLIC_FOLDER_MENU_BYTES = 2 * 1024 * 1024;
export const MAX_PUBLIC_FOLDER_MANIFEST_BYTES = 2 * 1024 * 1024;

const MAX_PUBLIC_ASSET_BYTES = 15 * 1024 * 1024;
const MENU_NAME = "published-menu.json";
const MANIFEST_NAME = "manifest.json";
const JSON_MIME_TYPE = "application/json";
const SAFE_ASSET_PATH =
  /^assets\/[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/;
const DECIMAL_INTEGER = /^(?:0|[1-9]\d{0,19})$/;
const LOWERCASE_SHA256 = /^[a-f0-9]{64}$/;
const LOWERCASE_MD5 = /^[a-f0-9]{32}$/;

const driveIdSchema = z.string().regex(driveFileIdPattern);
const resourceKeySchema = z.string().regex(driveResourceKeyPattern);
const decimalIntegerSchema = z.string().regex(DECIMAL_INTEGER);

export const publicFolderChildSchema = z
  .object({
    id: driveIdSchema,
    name: z.string().min(1).max(255),
    mimeType: z.string().min(1).max(255),
    size: decimalIntegerSchema.optional(),
    md5Checksum: z.string().regex(LOWERCASE_MD5).optional(),
    sha256Checksum: z.string().regex(LOWERCASE_SHA256).optional(),
    modifiedTime: z.string().datetime({ offset: true }),
    version: decimalIntegerSchema,
    parents: z.array(driveIdSchema).length(1),
    trashed: z.literal(false),
    resourceKey: resourceKeySchema.optional(),
  })
  .strict();

export type PublicFolderChild = z.infer<typeof publicFolderChildSchema>;

export const publicFolderListSchema = z
  .object({
    kind: z.literal("drive#fileList"),
    incompleteSearch: z.literal(false).optional(),
    nextPageToken: z.string().min(1).max(2_048).optional(),
    files: z.array(publicFolderChildSchema).max(100),
  })
  .strict();

const publishedFolderManifestFileSchema = z
  .object({
    path: z.string().min(1).max(255),
    fileId: driveIdSchema,
    resourceKey: resourceKeySchema.optional(),
    mimeType: z.enum([
      JSON_MIME_TYPE,
      "image/jpeg",
      "image/png",
      "image/webp",
    ]),
    size: z.number().int().positive().max(MAX_PUBLIC_ASSET_BYTES),
    sha256: z.string().regex(LOWERCASE_SHA256),
  })
  .strict();

export const publishedMenuFolderManifestSchema = z
  .object({
    schemaVersion: z.literal(1),
    format: z.literal("cafe-digital-menu-folder-publish"),
    revision: z.number().int().positive(),
    publishedAt: z.string().datetime({ offset: true }),
    menuPath: z.literal(MENU_NAME),
    menuSha256: z.string().regex(LOWERCASE_SHA256),
    files: z.array(publishedFolderManifestFileSchema).min(1).max(50_000),
  })
  .strict()
  .superRefine((manifest, context) => {
    const paths = new Set<string>();
    const fileIds = new Set<string>();
    manifest.files.forEach((file, index) => {
      if (paths.has(file.path)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Published file paths must be unique.",
          path: ["files", index, "path"],
        });
      }
      paths.add(file.path);
      if (fileIds.has(file.fileId)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Published Drive file IDs must be unique.",
          path: ["files", index, "fileId"],
        });
      }
      fileIds.add(file.fileId);

      if (index === 0) {
        if (
          file.path !== MENU_NAME ||
          file.mimeType !== JSON_MIME_TYPE ||
          file.size > MAX_PUBLIC_FOLDER_MENU_BYTES ||
          file.sha256 !== manifest.menuSha256
        ) {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            message:
              "The first manifest file must describe published-menu.json.",
            path: ["files", index],
          });
        }
      } else if (!SAFE_ASSET_PATH.test(file.path)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Published asset path is invalid.",
          path: ["files", index, "path"],
        });
      } else if (file.mimeType === JSON_MIME_TYPE) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Published assets must use an allowed image MIME type.",
          path: ["files", index, "mimeType"],
        });
      }
    });

    for (let index = 2; index < manifest.files.length; index++) {
      const previous = manifest.files[index - 1]!;
      const current = manifest.files[index]!;
      if (
        previous.path > current.path ||
        (previous.path === current.path &&
          previous.fileId > current.fileId)
      ) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Published asset manifest entries must be sorted.",
          path: ["files", index],
        });
      }
    }
  });

export type PublishedMenuFolderManifest = z.infer<
  typeof publishedMenuFolderManifestSchema
>;

export interface PublishedFolderSelection {
  menuFile: PublicFolderChild;
  manifestFile?: PublicFolderChild;
}

function parseAdvertisedSize(
  value: string | undefined,
  maximumBytes: number,
): number | null {
  if (value === undefined) return null;
  const size = Number(value);
  return Number.isSafeInteger(size) && size > 0 && size <= maximumBytes
    ? size
    : null;
}

function isDirectJsonChild(
  file: PublicFolderChild,
  folderId: string,
  maximumBytes: number,
): boolean {
  return (
    file.mimeType === JSON_MIME_TYPE &&
    file.parents[0] === folderId &&
    parseAdvertisedSize(file.size, maximumBytes) !== null
  );
}

export function selectPublishedFolderFiles(
  input: unknown,
  folderId: string,
): PublishedFolderSelection {
  if (!driveFileIdPattern.test(folderId)) {
    throw new TypeError("Published Drive folder ID is invalid.");
  }

  const listing = publicFolderListSchema.parse(input);
  if (listing.nextPageToken) {
    throw new Error("The published Drive folder has too many direct children.");
  }

  const menuMatches = listing.files.filter(
    (file) => file.name === MENU_NAME,
  );
  if (
    menuMatches.length !== 1 ||
    !isDirectJsonChild(
      menuMatches[0]!,
      folderId,
      MAX_PUBLIC_FOLDER_MENU_BYTES,
    )
  ) {
    throw new Error(
      "The published Drive folder must contain exactly one valid published-menu.json.",
    );
  }

  const manifestMatches = listing.files.filter(
    (file) => file.name === MANIFEST_NAME,
  );
  const manifestFile =
    manifestMatches.length === 1 &&
    isDirectJsonChild(
      manifestMatches[0]!,
      folderId,
      MAX_PUBLIC_FOLDER_MANIFEST_BYTES,
    )
      ? manifestMatches[0]
      : undefined;

  return {
    menuFile: menuMatches[0]!,
    ...(manifestFile ? { manifestFile } : {}),
  };
}

function decodeJson(bytes: Uint8Array, name: string): unknown {
  try {
    return JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    ) as unknown;
  } catch (error) {
    throw new Error(`${name} is not valid UTF-8 JSON.`, { cause: error });
  }
}

export function parsePublishedFolderMenu(
  bytes: Uint8Array,
  metadata: PublicFolderChild,
): { menu: PublicMenu; sha256: string } {
  if (
    bytes.byteLength === 0 ||
    bytes.byteLength > MAX_PUBLIC_FOLDER_MENU_BYTES
  ) {
    throw new Error("The published menu JSON is empty or too large.");
  }

  const sha256 = createHash("sha256").update(bytes).digest("hex");
  if (
    metadata.sha256Checksum &&
    metadata.sha256Checksum !== sha256
  ) {
    throw new Error("The published menu SHA-256 does not match Drive metadata.");
  }
  if (
    metadata.md5Checksum &&
    metadata.md5Checksum !==
      createHash("md5").update(bytes).digest("hex")
  ) {
    throw new Error("The published menu MD5 does not match Drive metadata.");
  }

  return {
    menu: publicMenuSchema.parse(decodeJson(bytes, MENU_NAME)),
    sha256,
  };
}

export function validateAdvisoryFolderManifest(
  bytes: Uint8Array,
  {
    menu,
    menuFile,
    menuSha256,
  }: {
    menu: PublicMenu;
    menuFile: PublicFolderChild;
    menuSha256: string;
  },
): PublishedMenuFolderManifest | null {
  try {
    if (
      bytes.byteLength === 0 ||
      bytes.byteLength > MAX_PUBLIC_FOLDER_MANIFEST_BYTES
    ) {
      return null;
    }
    const manifest = publishedMenuFolderManifestSchema.parse(
      decodeJson(bytes, MANIFEST_NAME),
    );
    const manifestMenu = manifest.files[0]!;
    const metadataMatches =
      manifest.revision === menu.revision &&
      manifest.publishedAt === menu.publishedAt &&
      manifest.menuSha256 === menuSha256 &&
      manifestMenu.fileId === menuFile.id &&
      manifestMenu.resourceKey === menuFile.resourceKey &&
      manifestMenu.size === Number(menuFile.size);
    if (!metadataMatches) return null;

    const expectedAssetIds = getPublishedImageFileIds(menu);
    const manifestAssetIds = new Set(
      manifest.files.slice(1).map((file) => file.fileId),
    );
    if (
      expectedAssetIds.size !== manifestAssetIds.size ||
      [...expectedAssetIds].some(
        (fileId) => !manifestAssetIds.has(fileId),
      )
    ) {
      return null;
    }
    return manifest;
  } catch {
    return null;
  }
}
