import { createHash } from "node:crypto";

import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";

import { mockMenu } from "../../src/lib/menu";
import {
  MAX_PUBLIC_MENU_BYTES,
  parsePublishedMenuArchive,
} from "../../src/lib/menu/published-archive";

function validEntries() {
  const menu = strToU8(JSON.stringify(mockMenu));
  const manifest = strToU8(
    JSON.stringify({
      schemaVersion: 1,
      format: "cafe-digital-menu-publish",
      revision: mockMenu.revision,
      publishedAt: mockMenu.publishedAt,
      menuPath: "published-menu.json",
      menuSha256: createHash("sha256").update(menu).digest("hex"),
    }),
  );
  return { menu, manifest };
}

function zipWithDuplicateNames(
  entries: Array<[string, Uint8Array]>,
): Uint8Array {
  const placeholder = "duplicate-menu.json";
  const archive = zipSync(
    Object.fromEntries(
      entries.map(([name, value], index) => [
        index === 1 ? placeholder : name,
        value,
      ]),
    ),
  );
  const encodedPlaceholder = strToU8(placeholder);
  const encodedDuplicate = strToU8(entries[1]![0]);
  for (let offset = 0; offset <= archive.length - encodedPlaceholder.length; offset++) {
    let matches = true;
    for (let index = 0; index < encodedPlaceholder.length; index++) {
      if (archive[offset + index] !== encodedPlaceholder[index]) {
        matches = false;
        break;
      }
    }
    if (matches) archive.set(encodedDuplicate, offset);
  }
  return archive;
}

describe("published menu ZIP validation", () => {
  it("accepts the exact menu and matching manifest contract", () => {
    const { menu, manifest } = validEntries();
    const archive = zipSync({
      "published-menu.json": menu,
      "manifest.json": manifest,
    });

    expect(parsePublishedMenuArchive(archive)).toEqual({
      menu: mockMenu,
      manifest: JSON.parse(new TextDecoder().decode(manifest)),
    });
  });

  it("rejects extra and nested/path-traversal entries", () => {
    const { menu, manifest } = validEntries();
    expect(() =>
      parsePublishedMenuArchive(
        zipSync({
          "published-menu.json": menu,
          "manifest.json": manifest,
          "notes.txt": strToU8("unexpected"),
        }),
      ),
    ).toThrow(/unexpected entry/i);
    expect(() =>
      parsePublishedMenuArchive(
        zipSync({
          "../published-menu.json": menu,
          "manifest.json": manifest,
        }),
      ),
    ).toThrow(/unexpected entry/i);
  });

  it("rejects duplicate required entries", () => {
    const { menu, manifest } = validEntries();
    const archive = zipWithDuplicateNames([
      ["published-menu.json", menu],
      ["published-menu.json", menu],
      ["manifest.json", manifest],
    ]);
    expect(() => parsePublishedMenuArchive(archive)).toThrow(/duplicate entry/i);
  });

  it("rejects a hash or revision that does not match the menu", () => {
    const { menu, manifest } = validEntries();
    const badHash = {
      ...JSON.parse(new TextDecoder().decode(manifest)),
      menuSha256: "0".repeat(64),
    };
    expect(() =>
      parsePublishedMenuArchive(
        zipSync({
          "published-menu.json": menu,
          "manifest.json": strToU8(JSON.stringify(badHash)),
        }),
      ),
    ).toThrow(/hash does not match/i);

    const badRevision = {
      ...JSON.parse(new TextDecoder().decode(manifest)),
      revision: mockMenu.revision + 1,
    };
    expect(() =>
      parsePublishedMenuArchive(
        zipSync({
          "published-menu.json": menu,
          "manifest.json": strToU8(JSON.stringify(badRevision)),
        }),
      ),
    ).toThrow(/manifest does not match/i);
  });

  it("rejects an entry advertising an oversized expansion before parsing JSON", () => {
    const { manifest } = validEntries();
    const oversized = new Uint8Array(MAX_PUBLIC_MENU_BYTES + 1);
    const archive = zipSync(
      {
        "published-menu.json": oversized,
        "manifest.json": manifest,
      },
      { level: 9 },
    );

    expect(archive.byteLength).toBeLessThan(MAX_PUBLIC_MENU_BYTES);
    expect(() => parsePublishedMenuArchive(archive)).toThrow(
      /invalid entry size/i,
    );
  });
});
