import { describe, expect, it } from "vitest";

import { mockMenu } from "../../src/lib/menu";
import { parsePublishedMenuArchive } from "../../src/lib/menu/published-archive";
import { createPublishedMenuZip } from "../../src/lib/server/drive/published-menu-zip";

describe("createPublishedMenuZip", () => {
  it("builds a validated deterministic archive with the menu and manifest", () => {
    const first = createPublishedMenuZip(mockMenu);
    const second = createPublishedMenuZip(mockMenu);
    const parsed = parsePublishedMenuArchive(first);

    expect(first).toEqual(second);
    expect(parsed.menu).toEqual(mockMenu);
    expect(parsed.manifest).toMatchObject({
      schemaVersion: 1,
      format: "cafe-digital-menu-publish",
      revision: mockMenu.revision,
      publishedAt: mockMenu.publishedAt,
      menuPath: "published-menu.json",
    });
  });
});
