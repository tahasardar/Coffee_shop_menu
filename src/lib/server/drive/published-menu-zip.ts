import "server-only";

import { createHash } from "node:crypto";

import { strToU8, zipSync } from "fflate";

import {
  parsePublishedMenuArchive,
  publishedMenuArchiveManifestSchema,
} from "@/lib/menu/published-archive";
import { publicMenuSchema } from "@/lib/menu/schemas";
import type { PublicMenu } from "@/lib/menu/types";

export function createPublishedMenuZip(input: PublicMenu): Uint8Array {
  const menu = publicMenuSchema.parse(input);
  const menuBytes = strToU8(JSON.stringify(menu, null, 2));
  const manifest = publishedMenuArchiveManifestSchema.parse({
    schemaVersion: 1,
    format: "cafe-digital-menu-publish",
    revision: menu.revision,
    publishedAt: menu.publishedAt,
    menuPath: "published-menu.json",
    menuSha256: createHash("sha256").update(menuBytes).digest("hex"),
  });
  const archive = zipSync(
    {
      "published-menu.json": [
        menuBytes,
        { level: 6, mtime: new Date(menu.publishedAt) },
      ],
      "manifest.json": [
        strToU8(JSON.stringify(manifest, null, 2)),
        { level: 6, mtime: new Date(menu.publishedAt) },
      ],
    },
    { level: 6 },
  );

  // Validate the exact bytes that will be committed to Drive.
  const parsed = parsePublishedMenuArchive(archive);
  if (
    parsed.menu.revision !== menu.revision ||
    parsed.menu.publishedAt !== menu.publishedAt
  ) {
    throw new Error("The generated published menu archive is inconsistent.");
  }
  return archive;
}
