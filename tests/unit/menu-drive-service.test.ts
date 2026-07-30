import { describe, expect, it } from "vitest";

import { DriveError } from "../../src/lib/drive/errors";
import { MockDriveAdapter } from "../../src/lib/drive/mock-adapter";
import { mockDraftMenu } from "../../src/lib/menu";
import { MenuDriveService } from "../../src/lib/server/drive/menu-drive-service";

const tinyPng = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00,
]);

describe("MenuDriveService with an in-memory Drive", () => {
  it("creates and rediscovers one stable setup", async () => {
    const adapter = new MockDriveAdapter();
    const service = new MenuDriveService(adapter);
    const setup = await service.setup(
      undefined,
      new Date("2026-07-30T12:00:00.000Z"),
    );
    const second = await service.setup(
      undefined,
      new Date("2026-07-30T13:00:00.000Z"),
    );

    expect(second.rootFolderId).toBe(setup.rootFolderId);
    expect(second.publishedMenuFileId).toBe(
      setup.publishedMenuFileId,
    );
    expect(await service.findSetup()).toMatchObject({
      rootFolderId: setup.rootFolderId,
      settingsFileId: setup.settingsFileId,
    });
    const publishedPermissions = await adapter.listPermissions(
      setup.publishedMenuFileId,
    );
    expect(publishedPermissions).toContainEqual(
      expect.objectContaining({ type: "anyone", role: "reader" }),
    );
  });

  it("saves a strict private draft with optimistic concurrency", async () => {
    const adapter = new MockDriveAdapter();
    const service = new MenuDriveService(adapter);
    const setup = await service.setup();
    const file = await adapter.getFile(setup.draftMenuFileId);
    const draft = await service.loadDraft(setup.draftMenuFileId);
    draft.business.internalNotes = "private operational note";

    await service.saveDraft(setup.draftMenuFileId, draft, {
      expectedEtag: file.etag,
      now: new Date("2026-07-30T14:00:00.000Z"),
    });
    await expect(
      service.saveDraft(setup.draftMenuFileId, draft, {
        expectedEtag: file.etag,
      }),
    ).rejects.toMatchObject({ code: "conflict" });
  });

  it("uploads validated images privately and publishes by updating the stable file", async () => {
    const adapter = new MockDriveAdapter();
    const service = new MenuDriveService(adapter);
    const setup = await service.setup();
    const stablePublishedId = setup.publishedMenuFileId;
    const image = await service.uploadImage(setup, {
      kind: "items",
      name: "../Seasonal special.PNG",
      mimeType: "image/png",
      bytes: tinyPng,
    });
    expect(image.name).toBe("Seasonal special.png");
    expect(await adapter.listPermissions(image.id)).toEqual([]);

    const draft = structuredClone(mockDraftMenu);
    draft.items[0]!.imageFileId = image.id;
    draft.items[0]!.imageUrl = null;
    draft.items[0]!.internalNotes = "never publish me";
    draft.categories[1]!.isVisible = false;

    const result = await service.publishDraft(setup, draft, {
      now: new Date("2026-07-30T15:00:00.000Z"),
    });
    expect(result.publishedFile.id).toBe(stablePublishedId);
    expect(result.menu.items[0]!.imageFileId).toBe(image.id);
    expect(
      result.menu.items.some(
        (item) => item.categoryId === draft.categories[1]!.id,
      ),
    ).toBe(false);
    expect(JSON.stringify(result.menu)).not.toContain("never publish me");
    expect(await adapter.listPermissions(image.id)).toContainEqual(
      expect.objectContaining({ type: "anyone", role: "reader" }),
    );

    draft.items[0]!.imageFileId = null;
    draft.items[0]!.imageUrl = "/images/cappuccino.png";
    await service.publishDraft(setup, draft, {
      now: new Date("2026-07-30T16:00:00.000Z"),
    });
    expect(await adapter.listPermissions(image.id)).toEqual([]);
  });

  it("rejects spoofed or mismatched image content", async () => {
    const adapter = new MockDriveAdapter();
    const service = new MenuDriveService(adapter);
    const setup = await service.setup();

    await expect(
      service.uploadImage(setup, {
        kind: "items",
        name: "not-an-image.png",
        mimeType: "image/png",
        bytes: new TextEncoder().encode("<script>alert(1)</script>"),
      }),
    ).rejects.toBeInstanceOf(DriveError);
  });

  it("rolls back newly public image permissions when the stable write conflicts", async () => {
    const adapter = new MockDriveAdapter();
    const service = new MenuDriveService(adapter);
    const setup = await service.setup();
    const image = await service.uploadImage(setup, {
      kind: "items",
      name: "new.png",
      mimeType: "image/png",
      bytes: tinyPng,
    });
    const draft = structuredClone(mockDraftMenu);
    draft.items[0]!.imageFileId = image.id;

    await expect(
      service.publishDraft(setup, draft, {
        expectedPublishedEtag: '"stale-revision"',
      }),
    ).rejects.toMatchObject({ code: "conflict" });
    expect(await adapter.listPermissions(image.id)).toEqual([]);
  });
});
