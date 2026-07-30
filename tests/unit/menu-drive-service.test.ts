import { describe, expect, it, vi } from "vitest";

import { DriveError } from "../../src/lib/drive/errors";
import { MockDriveAdapter } from "../../src/lib/drive/mock-adapter";
import type { MenuDriveSetup } from "../../src/lib/drive/menu-storage";
import { parsePublishedMenuArchive } from "../../src/lib/menu/published-archive";
import { mockDraftMenu } from "../../src/lib/menu";
import { MenuDriveService } from "../../src/lib/server/drive/menu-drive-service";

const tinyPng = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00,
]);

async function publishEtags(
  adapter: MockDriveAdapter,
  setup: MenuDriveSetup,
) {
  const [draft, publishedZip] = await Promise.all([
    adapter.getFile(setup.draftMenuFileId),
    adapter.getFile(setup.publishedMenuZipFileId),
  ]);
  return {
    expectedDraftEtag: draft.etag,
    expectedPublishedZipEtag: publishedZip.etag,
  };
}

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
    expect(
      await adapter.listPermissions(setup.publishedMenuZipFileId),
    ).toContainEqual(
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
      ...(await publishEtags(adapter, setup)),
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
    expect(
      parsePublishedMenuArchive(
        (await adapter.downloadFile(setup.publishedMenuZipFileId)).bytes,
      ).menu.revision,
    ).toBe(result.menu.revision);

    draft.items[0]!.imageFileId = null;
    draft.items[0]!.imageUrl = "/images/cappuccino.png";
    await service.publishDraft(setup, draft, {
      ...(await publishEtags(adapter, setup)),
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
        expectedDraftEtag: (
          await adapter.getFile(setup.draftMenuFileId)
        ).etag,
        expectedPublishedEtag: '"stale-revision"',
      }),
    ).rejects.toMatchObject({ code: "conflict" });
    expect(await adapter.listPermissions(image.id)).toEqual([]);
  });

  it("preflights the client draft ETag before changing the canonical ZIP", async () => {
    const adapter = new MockDriveAdapter();
    const service = new MenuDriveService(adapter);
    const setup = await service.setup();
    const before = await adapter.downloadFile(
      setup.publishedMenuZipFileId,
    );
    const publishedZip = await adapter.getFile(
      setup.publishedMenuZipFileId,
    );

    await expect(
      service.publishDraft(setup, structuredClone(mockDraftMenu), {
        expectedDraftEtag: '"stale-draft"',
        expectedPublishedZipEtag: publishedZip.etag,
      }),
    ).rejects.toMatchObject({ code: "conflict" });
    expect(
      await adapter.downloadFile(setup.publishedMenuZipFileId),
    ).toEqual(before);
  });

  it("migrates a legacy JSON-only setup without changing the stable JSON IDs or menu", async () => {
    const originalAdapter = new MockDriveAdapter();
    const originalService = new MenuDriveService(originalAdapter);
    const originalSetup = await originalService.setup();
    const originalPublished = await originalAdapter.downloadJson(
      originalSetup.publishedMenuFileId,
    );
    const legacySnapshot = originalAdapter
      .snapshot()
      .filter(
        (file) =>
          file.metadata.id !== originalSetup.publishedMenuZipFileId,
      );
    const settings = legacySnapshot.find(
      (file) => file.metadata.id === originalSetup.settingsFileId,
    )!;
    const legacySettings = JSON.parse(settings.text!) as Record<
      string,
      unknown
    >;
    delete legacySettings.publishedMenuZipFileId;
    delete legacySettings.pendingAssetCleanupFileIds;
    delete legacySettings.pendingPublishedJsonSync;
    settings.text = JSON.stringify(legacySettings);

    const adapter = new MockDriveAdapter(legacySnapshot);
    const service = new MenuDriveService(adapter);
    const migrated = await service.findSetup();

    expect(migrated).not.toBeNull();
    expect(migrated!.draftMenuFileId).toBe(
      originalSetup.draftMenuFileId,
    );
    expect(migrated!.publishedMenuFileId).toBe(
      originalSetup.publishedMenuFileId,
    );
    expect(migrated!.publishedMenuZipFileId).toBeTruthy();
    expect(
      parsePublishedMenuArchive(
        (
          await adapter.downloadFile(
            migrated!.publishedMenuZipFileId,
          )
        ).bytes,
      ).menu,
    ).toEqual(originalPublished);
  });

  it("repairs an unreadable compatibility JSON after the canonical commit", async () => {
    const sourceAdapter = new MockDriveAdapter();
    const sourceService = new MenuDriveService(sourceAdapter);
    const setup = await sourceService.setup();
    const snapshot = sourceAdapter.snapshot();
    snapshot.find(
      (file) => file.metadata.id === setup.publishedMenuFileId,
    )!.text = "{not-json";
    const adapter = new MockDriveAdapter(snapshot);
    const service = new MenuDriveService(adapter);
    const result = await service.publishDraft(
      setup,
      structuredClone(mockDraftMenu),
      {
        ...(await publishEtags(adapter, setup)),
      },
    );

    expect(result.publishedJsonSynchronized).toBe(true);
    expect(
      await adapter.downloadJson(setup.publishedMenuFileId),
    ).toEqual(result.menu);
    expect(
      parsePublishedMenuArchive(
        (await adapter.downloadFile(setup.publishedMenuZipFileId)).bytes,
      ).menu,
    ).toEqual(result.menu);
  });

  it("fails closed before side effects when the canonical ZIP is unreadable", async () => {
    const sourceAdapter = new MockDriveAdapter();
    const sourceService = new MenuDriveService(sourceAdapter);
    const setup = await sourceService.setup();
    const snapshot = sourceAdapter.snapshot();
    snapshot.find(
      (file) => file.metadata.id === setup.publishedMenuZipFileId,
    )!.bytes = new Uint8Array([0x50, 0x4b, 0x00]);
    const adapter = new MockDriveAdapter(snapshot);
    const service = new MenuDriveService(adapter);
    const jsonBefore = await adapter.downloadJson(
      setup.publishedMenuFileId,
    );

    await expect(
      service.publishDraft(setup, structuredClone(mockDraftMenu), {
        ...(await publishEtags(adapter, setup)),
      }),
    ).rejects.toMatchObject({ code: "invalid_response" });
    expect(
      await adapter.downloadJson(setup.publishedMenuFileId),
    ).toEqual(jsonBefore);
  });

  it.each([
    ["outside the configured image folders", false],
    ["not owned by the connected account", true],
  ])("rejects a referenced managed image that is %s", async (_label, notOwned) => {
    const sourceAdapter = new MockDriveAdapter();
    const sourceService = new MenuDriveService(sourceAdapter);
    const setup = await sourceService.setup();
    const image = await sourceService.uploadImage(setup, {
      kind: "items",
      name: "managed.png",
      mimeType: "image/png",
      bytes: tinyPng,
    });
    const snapshot = sourceAdapter.snapshot();
    const imageFile = snapshot.find(
      (file) => file.metadata.id === image.id,
    )!;
    if (notOwned) {
      imageFile.metadata.ownedByMe = false;
    } else {
      imageFile.metadata.parents = [setup.rootFolderId];
    }
    const adapter = new MockDriveAdapter(snapshot);
    const service = new MenuDriveService(adapter);
    const draft = structuredClone(mockDraftMenu);
    draft.items[0]!.imageFileId = image.id;
    draft.items[0]!.imageUrl = null;

    await expect(
      service.publishDraft(setup, draft, {
        ...(await publishEtags(adapter, setup)),
      }),
    ).rejects.toMatchObject({ code: "forbidden" });
    expect(await adapter.listPermissions(image.id)).toEqual([]);
  });

  it("persists failed post-commit asset cleanup without reporting publish failure", async () => {
    const adapter = new MockDriveAdapter();
    const service = new MenuDriveService(adapter);
    const setup = await service.setup();
    const image = await service.uploadImage(setup, {
      kind: "items",
      name: "retired.png",
      mimeType: "image/png",
      bytes: tinyPng,
    });
    const withImage = structuredClone(mockDraftMenu);
    withImage.items[0]!.imageFileId = image.id;
    withImage.items[0]!.imageUrl = null;
    await service.publishDraft(setup, withImage, {
      ...(await publishEtags(adapter, setup)),
    });

    const deletePermission = adapter.deletePermission.bind(adapter);
    vi.spyOn(adapter, "deletePermission").mockImplementation(
      async (fileId, permissionId) => {
        if (fileId === image.id) {
          throw new DriveError("network", { retryable: true });
        }
        await deletePermission(fileId, permissionId);
      },
    );
    const withoutImage = structuredClone(mockDraftMenu);
    const result = await service.publishDraft(setup, withoutImage, {
      ...(await publishEtags(adapter, setup)),
    });

    expect(result.warnings).toContainEqual(
      expect.objectContaining({ code: "ASSET_CLEANUP_PENDING" }),
    );
    expect(result.pendingAssetCleanupFileIds).toContain(image.id);
    expect((await service.findSetup())!.pendingAssetCleanupFileIds).toContain(
      image.id,
    );
    expect(
      parsePublishedMenuArchive(
        (await adapter.downloadFile(setup.publishedMenuZipFileId)).bytes,
      ).menu.revision,
    ).toBe(result.menu.revision);
  });

  it("returns a successful canonical publish when draft metadata sync races", async () => {
    const adapter = new MockDriveAdapter();
    const service = new MenuDriveService(adapter);
    const setup = await service.setup();
    const updateJsonFile = adapter.updateJsonFile.bind(adapter);
    vi.spyOn(adapter, "updateJsonFile").mockImplementation(
      async (fileId, value, options) => {
        if (fileId === setup.draftMenuFileId) {
          throw new DriveError("conflict", { status: 412 });
        }
        return updateJsonFile(fileId, value, options);
      },
    );

    const result = await service.publishDraft(
      setup,
      structuredClone(mockDraftMenu),
      { ...(await publishEtags(adapter, setup)) },
    );

    expect(result.draftSynchronized).toBe(false);
    expect(result.warnings).toContainEqual(
      expect.objectContaining({ code: "DRAFT_SYNC_PENDING" }),
    );
    expect(
      parsePublishedMenuArchive(
        (await adapter.downloadFile(setup.publishedMenuZipFileId)).bytes,
      ).menu.revision,
    ).toBe(result.menu.revision);
  });

  it("returns a successful canonical publish when the JSON backup update fails", async () => {
    const adapter = new MockDriveAdapter();
    const service = new MenuDriveService(adapter);
    const setup = await service.setup();
    const updateJsonFile = adapter.updateJsonFile.bind(adapter);
    vi.spyOn(adapter, "updateJsonFile").mockImplementation(
      async (fileId, value, options) => {
        if (fileId === setup.publishedMenuFileId) {
          throw new DriveError("network", { retryable: true });
        }
        return updateJsonFile(fileId, value, options);
      },
    );

    const result = await service.publishDraft(
      setup,
      structuredClone(mockDraftMenu),
      { ...(await publishEtags(adapter, setup)) },
    );

    expect(result.publishedJsonSynchronized).toBe(false);
    expect(result.warnings).toContainEqual(
      expect.objectContaining({
        code: "PUBLISHED_JSON_SYNC_PENDING",
      }),
    );
    expect((await service.findSetup())!.pendingPublishedJsonSync).toBe(
      true,
    );
  });
});
