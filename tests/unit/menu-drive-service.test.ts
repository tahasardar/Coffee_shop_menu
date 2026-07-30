import { describe, expect, it, vi } from "vitest";

import { DriveError } from "../../src/lib/drive/errors";
import { MockDriveAdapter } from "../../src/lib/drive/mock-adapter";
import type { MenuDriveSetup } from "../../src/lib/drive/menu-storage";
import { publishedMenuFolderManifestSchema } from "../../src/lib/menu/published-folder";
import { mockDraftMenu } from "../../src/lib/menu";
import { MenuDriveService } from "../../src/lib/server/drive/menu-drive-service";

const tinyPng = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00,
]);

async function publishEtags(
  adapter: MockDriveAdapter,
  setup: MenuDriveSetup,
) {
  const [draft, published] = await Promise.all([
    adapter.getFile(setup.draftMenuFileId),
    adapter.getFile(setup.publishedMenuFileId),
  ]);
  return {
    expectedDraftEtag: draft.etag,
    expectedPublishedEtag: published.etag,
  };
}

function liveAssets(adapter: MockDriveAdapter, setup: MenuDriveSetup) {
  return adapter
    .snapshot()
    .filter(
      (file) =>
        file.metadata.trashed !== true &&
        file.metadata.parents.includes(setup.publishedAssetsFolderId),
    );
}

async function readManifest(
  adapter: MockDriveAdapter,
  setup: MenuDriveSetup,
) {
  return publishedMenuFolderManifestSchema.parse(
    await adapter.downloadJson(setup.publishedManifestFileId),
  );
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
    expect(second.publishedMenuFileId).toBe(setup.publishedMenuFileId);
    expect(second.publishedMenuFolderId).toBe(
      setup.publishedMenuFolderId,
    );
    expect(second.publishedManifestFileId).toBe(
      setup.publishedManifestFileId,
    );
    expect(await service.findSetup()).toMatchObject({
      rootFolderId: setup.rootFolderId,
      settingsFileId: setup.settingsFileId,
    });

    // Only the public folder is shared; the private app folder never is.
    expect(
      await adapter.listPermissions(setup.publishedMenuFolderId),
    ).toContainEqual(
      expect.objectContaining({ type: "anyone", role: "reader" }),
    );
    expect(await adapter.listPermissions(setup.rootFolderId)).toEqual([]);

    const manifest = await readManifest(adapter, setup);
    expect(manifest.files[0]).toMatchObject({
      path: "published-menu.json",
      fileId: setup.publishedMenuFileId,
      mimeType: "application/json",
    });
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

  it("publishes a public copy of each referenced image and keeps the original private", async () => {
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
    const itemId = draft.items[0]!.id;
    draft.items[0]!.imageFileId = image.id;
    draft.items[0]!.imageUrl = null;
    draft.items[0]!.internalNotes = "never publish me";
    draft.categories[1]!.isVisible = false;

    const result = await service.publishDraft(setup, draft, {
      ...(await publishEtags(adapter, setup)),
      now: new Date("2026-07-30T15:00:00.000Z"),
    });

    expect(result.publishedFile.id).toBe(stablePublishedId);
    expect(result.manifestSynchronized).toBe(true);

    // The menu points at a public copy, never at the private original.
    const publishedItem = result.menu.items.find(
      (item) => item.id === itemId,
    )!;
    const publicCopyId = publishedItem.imageFileId!;
    expect(publicCopyId).not.toBe(image.id);
    expect((await adapter.getFile(publicCopyId)).parents).toContain(
      setup.publishedAssetsFolderId,
    );
    expect(await adapter.listPermissions(image.id)).toEqual([]);

    expect(
      result.menu.items.some(
        (item) => item.categoryId === draft.categories[1]!.id,
      ),
    ).toBe(false);
    expect(JSON.stringify(result.menu)).not.toContain("never publish me");

    const manifest = await readManifest(adapter, setup);
    expect(manifest.revision).toBe(result.menu.revision);
    expect(manifest.files.map((file) => file.fileId)).toContain(
      publicCopyId,
    );

    // Dropping the image retires its public copy on the next publish.
    draft.items[0]!.imageFileId = null;
    draft.items[0]!.imageUrl = "/images/cappuccino.png";
    await service.publishDraft(setup, draft, {
      ...(await publishEtags(adapter, setup)),
      now: new Date("2026-07-30T16:00:00.000Z"),
    });
    expect((await adapter.getFile(publicCopyId)).trashed).toBe(true);
    expect(liveAssets(adapter, setup)).toEqual([]);
  });

  it("reuses the existing public copy when an image is republished unchanged", async () => {
    const adapter = new MockDriveAdapter();
    const service = new MenuDriveService(adapter);
    const setup = await service.setup();
    const image = await service.uploadImage(setup, {
      kind: "items",
      name: "stable.png",
      mimeType: "image/png",
      bytes: tinyPng,
    });
    const draft = structuredClone(mockDraftMenu);
    draft.items[0]!.imageFileId = image.id;
    draft.items[0]!.imageUrl = null;

    const first = await service.publishDraft(setup, draft, {
      ...(await publishEtags(adapter, setup)),
    });
    const firstCopyId = first.menu.items.find(
      (item) => item.id === draft.items[0]!.id,
    )!.imageFileId;

    const second = await service.publishDraft(setup, draft, {
      ...(await publishEtags(adapter, setup)),
    });
    const secondCopyId = second.menu.items.find(
      (item) => item.id === draft.items[0]!.id,
    )!.imageFileId;

    expect(secondCopyId).toBe(firstCopyId);
    expect(liveAssets(adapter, setup)).toHaveLength(1);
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

  it("rolls back newly created public copies when the canonical write fails", async () => {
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
    draft.items[0]!.imageUrl = null;

    const updateJsonFile = adapter.updateJsonFile.bind(adapter);
    vi.spyOn(adapter, "updateJsonFile").mockImplementation(
      async (fileId, value, options) => {
        if (fileId === setup.publishedMenuFileId) {
          throw new DriveError("conflict", { status: 412 });
        }
        return updateJsonFile(fileId, value, options);
      },
    );

    await expect(
      service.publishDraft(setup, draft, {
        ...(await publishEtags(adapter, setup)),
      }),
    ).rejects.toMatchObject({ code: "conflict" });

    expect(liveAssets(adapter, setup)).toEqual([]);
    expect(await adapter.listPermissions(image.id)).toEqual([]);
  });

  it("preflights the client draft ETag before touching the published menu", async () => {
    const adapter = new MockDriveAdapter();
    const service = new MenuDriveService(adapter);
    const setup = await service.setup();
    const before = await adapter.downloadJson(setup.publishedMenuFileId);
    const published = await adapter.getFile(setup.publishedMenuFileId);

    await expect(
      service.publishDraft(setup, structuredClone(mockDraftMenu), {
        expectedDraftEtag: '"stale-draft"',
        expectedPublishedEtag: published.etag,
      }),
    ).rejects.toMatchObject({ code: "conflict" });
    expect(await adapter.downloadJson(setup.publishedMenuFileId)).toEqual(
      before,
    );
  });

  it("migrates a legacy setup that predates the public folder", async () => {
    const originalAdapter = new MockDriveAdapter();
    const originalService = new MenuDriveService(originalAdapter);
    const originalSetup = await originalService.setup();
    const originalPublished = await originalAdapter.downloadJson(
      originalSetup.publishedMenuFileId,
    );

    const snapshot = originalAdapter.snapshot();
    const settings = snapshot.find(
      (file) => file.metadata.id === originalSetup.settingsFileId,
    )!;
    const legacySettings = JSON.parse(settings.text!) as Record<
      string,
      unknown
    >;
    delete legacySettings.publishedMenuFolderId;
    delete legacySettings.publishedAssetsFolderId;
    delete legacySettings.publishedManifestFileId;
    settings.text = JSON.stringify(legacySettings);

    const adapter = new MockDriveAdapter(snapshot);
    const service = new MenuDriveService(adapter);
    const migrated = await service.findSetup();

    expect(migrated).not.toBeNull();
    expect(migrated!.draftMenuFileId).toBe(originalSetup.draftMenuFileId);
    expect(migrated!.publishedMenuFileId).toBe(
      originalSetup.publishedMenuFileId,
    );
    expect(migrated!.publishedMenuFolderId).toBeTruthy();
    expect(migrated!.publishedAssetsFolderId).toBeTruthy();
    expect(migrated!.publishedManifestFileId).toBeTruthy();
    expect(
      await adapter.downloadJson(migrated!.publishedMenuFileId),
    ).toEqual(originalPublished);
  });

  it("fails closed before side effects when the published menu JSON is unreadable", async () => {
    const sourceAdapter = new MockDriveAdapter();
    const sourceService = new MenuDriveService(sourceAdapter);
    const setup = await sourceService.setup();
    const snapshot = sourceAdapter.snapshot();
    snapshot.find(
      (file) => file.metadata.id === setup.publishedMenuFileId,
    )!.text = "{not-json";
    const adapter = new MockDriveAdapter(snapshot);
    const service = new MenuDriveService(adapter);
    const manifestBefore = await adapter.downloadJson(
      setup.publishedManifestFileId,
    );

    await expect(
      service.publishDraft(setup, structuredClone(mockDraftMenu), {
        ...(await publishEtags(adapter, setup)),
      }),
    ).rejects.toMatchObject({ code: "invalid_response" });
    expect(
      await adapter.downloadJson(setup.publishedManifestFileId),
    ).toEqual(manifestBefore);
  });

  it.each([
    ["outside the configured image folders", false],
    ["not owned by the connected account", true],
  ])(
    "rejects a referenced managed image that is %s",
    async (_label, notOwned) => {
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
      expect(liveAssets(adapter, setup)).toEqual([]);
    },
  );

  it("persists a failed public asset retirement without reporting publish failure", async () => {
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
    const first = await service.publishDraft(setup, withImage, {
      ...(await publishEtags(adapter, setup)),
    });
    const publicCopyId = first.menu.items.find(
      (item) => item.id === withImage.items[0]!.id,
    )!.imageFileId!;

    vi.spyOn(adapter, "trashFile").mockImplementation(async (fileId) => {
      throw new DriveError("network", {
        retryable: true,
        message: `trash failed for ${fileId}`,
      });
    });

    const result = await service.publishDraft(
      setup,
      structuredClone(mockDraftMenu),
      { ...(await publishEtags(adapter, setup)) },
    );

    expect(result.warnings).toContainEqual(
      expect.objectContaining({ code: "PUBLIC_ASSET_RETIREMENT_PENDING" }),
    );
    expect(result.pendingTrashFileIds).toContain(publicCopyId);
    expect((await service.findSetup())!.pendingTrashFileIds).toContain(
      publicCopyId,
    );
    expect(
      (await adapter.downloadJson(setup.publishedMenuFileId)) as {
        revision: number;
      },
    ).toMatchObject({ revision: result.menu.revision });
  });

  it("persists failed post-commit asset cleanup without reporting publish failure", async () => {
    const adapter = new MockDriveAdapter();
    const service = new MenuDriveService(adapter);
    const setup = await service.setup();
    const image = await service.uploadImage(setup, {
      kind: "items",
      name: "legacy-public.png",
      mimeType: "image/png",
      bytes: tinyPng,
    });
    const draft = structuredClone(mockDraftMenu);
    draft.items[0]!.imageFileId = image.id;
    draft.items[0]!.imageUrl = null;

    const listPermissions = adapter.listPermissions.bind(adapter);
    vi.spyOn(adapter, "listPermissions").mockImplementation(
      async (fileId) => {
        if (fileId === image.id) {
          throw new DriveError("network", { retryable: true });
        }
        return listPermissions(fileId);
      },
    );

    const result = await service.publishDraft(setup, draft, {
      ...(await publishEtags(adapter, setup)),
    });

    expect(result.warnings).toContainEqual(
      expect.objectContaining({ code: "ASSET_CLEANUP_PENDING" }),
    );
    expect(result.pendingAssetCleanupFileIds).toContain(image.id);
    expect(
      (await service.findSetup())!.pendingAssetCleanupFileIds,
    ).toContain(image.id);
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
      (await adapter.downloadJson(setup.publishedMenuFileId)) as {
        revision: number;
      },
    ).toMatchObject({ revision: result.menu.revision });
  });

  it("returns a successful canonical publish when the manifest update fails", async () => {
    const adapter = new MockDriveAdapter();
    const service = new MenuDriveService(adapter);
    const setup = await service.setup();
    const updateJsonFile = adapter.updateJsonFile.bind(adapter);
    vi.spyOn(adapter, "updateJsonFile").mockImplementation(
      async (fileId, value, options) => {
        if (fileId === setup.publishedManifestFileId) {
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

    expect(result.manifestSynchronized).toBe(false);
    expect(result.warnings).toContainEqual(
      expect.objectContaining({ code: "MANIFEST_SYNC_PENDING" }),
    );
    expect((await service.findSetup())!.pendingManifestSync).toBe(true);
  });
});
