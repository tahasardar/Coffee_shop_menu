import { createHash } from "node:crypto";

import { strToU8 } from "fflate";
import { describe, expect, it } from "vitest";

import { mockMenu } from "../../src/lib/menu";
import {
  parsePublishedFolderMenu,
  publishedMenuFolderManifestSchema,
  selectPublishedFolderFiles,
  validateAdvisoryFolderManifest,
  type PublicFolderChild,
} from "../../src/lib/menu/published-folder";

const folderId = "1FolderAbCdEfGhIjKlMnOpQrStUv";
const menuFileId = "1MenuAbCdEfGhIjKlMnOpQrStUvWx";
const assetFileId = "1AssetAbCdEfGhIjKlMnOpQrStUvW";
const modifiedTime = "2026-07-30T08:00:00.000Z";

function digest(algorithm: "md5" | "sha256", bytes: Uint8Array) {
  return createHash(algorithm).update(bytes).digest("hex");
}

function menuChild(
  bytes: Uint8Array,
  overrides: Partial<PublicFolderChild> = {},
): PublicFolderChild {
  return {
    id: menuFileId,
    name: "published-menu.json",
    mimeType: "application/json",
    size: String(bytes.byteLength),
    md5Checksum: digest("md5", bytes),
    sha256Checksum: digest("sha256", bytes),
    modifiedTime,
    version: "1",
    parents: [folderId],
    trashed: false,
    resourceKey: "0-menuResourceKey",
    ...overrides,
  };
}

function listing(files: PublicFolderChild[]) {
  return {
    kind: "drive#fileList",
    incompleteSearch: false,
    files,
  };
}

describe("published Drive folder validation", () => {
  it("selects exactly one bounded direct JSON child", () => {
    const bytes = strToU8(JSON.stringify(mockMenu));
    const child = menuChild(bytes);

    expect(selectPublishedFolderFiles(listing([child]), folderId)).toEqual({
      menuFile: child,
    });

    expect(() =>
      selectPublishedFolderFiles(
        listing([child, { ...child, id: assetFileId }]),
        folderId,
      ),
    ).toThrow(/exactly one/i);
    expect(() =>
      selectPublishedFolderFiles(
        listing([{ ...child, parents: [assetFileId] }]),
        folderId,
      ),
    ).toThrow(/exactly one/i);
    expect(() =>
      selectPublishedFolderFiles(
        { ...listing([child]), nextPageToken: "more" },
        folderId,
      ),
    ).toThrow(/too many/i);
  });

  it("validates menu bytes against Drive checksums and the public schema", () => {
    const bytes = strToU8(JSON.stringify(mockMenu));
    expect(parsePublishedFolderMenu(bytes, menuChild(bytes)).menu).toEqual(
      mockMenu,
    );
    expect(() =>
      parsePublishedFolderMenu(bytes, menuChild(bytes, {
        sha256Checksum: "0".repeat(64),
      })),
    ).toThrow(/sha-256/i);
    expect(() =>
      parsePublishedFolderMenu(strToU8("{}"), menuChild(strToU8("{}"))),
    ).toThrow();
  });

  it("enforces the deterministic expanded manifest contract", () => {
    const menu = structuredClone(mockMenu);
    menu.items[0]!.imageFileId = assetFileId;
    const menuBytes = strToU8(JSON.stringify(menu));
    const menuSha256 = digest("sha256", menuBytes);
    const manifest = {
      schemaVersion: 1,
      format: "cafe-digital-menu-folder-publish",
      revision: menu.revision,
      publishedAt: menu.publishedAt,
      menuPath: "published-menu.json",
      menuSha256,
      files: [
        {
          path: "published-menu.json",
          fileId: menuFileId,
          resourceKey: "0-menuResourceKey",
          mimeType: "application/json",
          size: menuBytes.byteLength,
          sha256: menuSha256,
        },
        {
          path: "assets/item.webp",
          fileId: assetFileId,
          resourceKey: "0-assetResourceKey",
          mimeType: "image/webp",
          size: 4,
          sha256: "a".repeat(64),
        },
      ],
    };

    expect(publishedMenuFolderManifestSchema.parse(manifest)).toEqual(
      manifest,
    );
    expect(
      validateAdvisoryFolderManifest(
        strToU8(JSON.stringify(manifest)),
        {
          menu,
          menuFile: menuChild(menuBytes),
          menuSha256,
        },
      ),
    ).toEqual(manifest);

    expect(() =>
      publishedMenuFolderManifestSchema.parse({
        ...manifest,
        files: [manifest.files[0], {
          ...manifest.files[1],
          path: "../escape.webp",
        }],
      }),
    ).toThrow();
  });

  it("treats a stale or incomplete manifest as advisory", () => {
    const bytes = strToU8(JSON.stringify(mockMenu));
    const stale = strToU8(
      JSON.stringify({
        schemaVersion: 1,
        format: "cafe-digital-menu-folder-publish",
        revision: mockMenu.revision + 1,
        publishedAt: mockMenu.publishedAt,
        menuPath: "published-menu.json",
        menuSha256: "0".repeat(64),
        files: [],
      }),
    );
    expect(
      validateAdvisoryFolderManifest(stale, {
        menu: mockMenu,
        menuFile: menuChild(bytes),
        menuSha256: digest("sha256", bytes),
      }),
    ).toBeNull();
  });
});
