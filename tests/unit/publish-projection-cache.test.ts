import { describe, expect, it, vi } from "vitest";

import { MockDriveAdapter } from "../../src/lib/drive/mock-adapter";
import type { MenuDriveSetup } from "../../src/lib/drive/menu-storage";
import { menuDriveSettingsSchema } from "../../src/lib/drive/menu-storage";
import { mockDraftMenu } from "../../src/lib/menu/mock-data";
import { menuDraftSchema } from "../../src/lib/menu/schemas";
import { MenuDriveService } from "../../src/lib/server/drive/menu-drive-service";

// Two distinct minimal WEBP payloads so the two items carry different photos.
const webpA = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x04, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x01,
]);
const webpB = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x04, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x02,
]);

function draftWithImages(images: Array<{ name: string; fileId: string }>) {
  const categoryId = crypto.randomUUID();
  return menuDraftSchema.parse({
    ...mockDraftMenu,
    updatedAt: "2026-07-30T12:00:00.000Z",
    categories: [
      {
        id: categoryId,
        name: { en: "Hot Coffee" },
        description: {},
        imageFileId: null,
        sortOrder: 0,
        isVisible: true,
      },
    ],
    items: images.map((image, index) => ({
      id: crypto.randomUUID(),
      categoryId,
      name: { en: image.name },
      shortDescription: {},
      fullDescription: {},
      price: 2000 + index,
      imageFileId: image.fileId,
      galleryFileIds: [],
      galleryUrls: [],
      tags: [],
      dietaryLabels: [],
      allergens: [],
      variations: [],
      addOns: [],
      isAvailable: true,
      isFeatured: false,
      sortOrder: index,
      isVisible: true,
    })),
  });
}

async function etags(adapter: MockDriveAdapter, setup: MenuDriveSetup) {
  const [draft, published] = await Promise.all([
    adapter.getFile(setup.draftMenuFileId),
    adapter.getFile(setup.publishedMenuFileId),
  ]);
  return {
    expectedDraftEtag: draft.etag,
    expectedPublishedEtag: published.etag,
  };
}

async function loadFreshSetup(service: MenuDriveService) {
  const setup = await service.findSetup();
  if (!setup) throw new Error("workspace missing");
  return setup;
}

describe("publish projection cache", () => {
  it("republishing a text-only edit downloads no image bytes and uploads no copies", async () => {
    const adapter = new MockDriveAdapter();
    const service = new MenuDriveService(adapter);
    const setup = await service.setup();

    const imageA = await service.uploadImage(setup, {
      kind: "items",
      name: "Espresso.jpg",
      mimeType: "image/webp",
      bytes: webpA,
    });
    const imageB = await service.uploadImage(setup, {
      kind: "items",
      name: "Latte.jpg",
      mimeType: "image/webp",
      bytes: webpB,
    });

    const draft = draftWithImages([
      { name: "Espresso", fileId: imageA.id },
      { name: "Latte", fileId: imageB.id },
    ]);
    const first = await service.publishDraft(setup, draft, {
      ...(await etags(adapter, setup)),
      now: new Date("2026-07-30T13:00:00.000Z"),
    });
    expect(first.warnings).toEqual([]);
    // Both photos were copied into the public folder on first publish.
    expect(first.pendingAssetCleanupFileIds).toEqual([]);

    // The cache round-trips through the settings file like production does.
    const rehydrated = await loadFreshSetup(service);
    expect(
      Object.keys(rehydrated.publicAssetProjectionCache),
    ).toEqual(expect.arrayContaining([imageA.id, imageB.id]));

    const download = vi.spyOn(adapter, "downloadFile");
    const upload = vi.spyOn(adapter, "uploadFile");
    const getFile = vi.spyOn(adapter, "getFile");
    const findChild = vi.spyOn(adapter, "findChild");
    const listChildren = vi.spyOn(adapter, "listChildren");

    const edited = menuDraftSchema.parse({
      ...draft,
      items: draft.items.map((item) => ({ ...item, price: item.price + 500 })),
    });
    const second = await service.publishDraft(rehydrated, edited, {
      ...(await etags(adapter, rehydrated)),
      now: new Date("2026-07-30T14:00:00.000Z"),
    });

    expect(second.menu.items[0].price).toBe(2500);
    expect(upload).not.toHaveBeenCalled();
    // The only bytes fetched are the two JSON files (previous published menu
    // and, inside the settings persist, the settings file) — no images.
    const downloadedIds = download.mock.calls.map(([fileId]) => fileId);
    expect(downloadedIds).not.toContain(imageA.id);
    expect(downloadedIds).not.toContain(imageB.id);
    // Image handling costs folder listings, never per-image requests: the
    // budget stays flat no matter how many photos the menu has.
    expect(findChild).not.toHaveBeenCalled();
    const perImageReads = getFile.mock.calls
      .map(([fileId]) => fileId)
      .filter((fileId) => fileId === imageA.id || fileId === imageB.id);
    expect(perImageReads).toEqual([]);
    expect(listChildren.mock.calls.length).toBeLessThanOrEqual(5);

    // And the manifest still records the correct hashes via the cache.
    expect(second.manifestSynchronized).toBe(true);
    expect(
      second.menu.items.every((item) => item.imageFileId),
    ).toBe(true);
  });

  it("a changed image is re-downloaded, re-copied, and the old copy retired", async () => {
    const adapter = new MockDriveAdapter();
    const service = new MenuDriveService(adapter);
    const setup = await service.setup();

    const image = await service.uploadImage(setup, {
      kind: "items",
      name: "Espresso.jpg",
      mimeType: "image/webp",
      bytes: webpA,
    });
    const draft = draftWithImages([{ name: "Espresso", fileId: image.id }]);
    const first = await service.publishDraft(setup, draft, {
      ...(await etags(adapter, setup)),
      now: new Date("2026-07-30T13:00:00.000Z"),
    });
    const firstCopyId = first.menu.items[0].imageFileId;

    // Owner replaces the photo in place: md5 changes, cache must miss.
    await adapter.updateFile(image.id, webpB, "image/webp");

    const rehydrated = await loadFreshSetup(service);
    const second = await service.publishDraft(rehydrated, draft, {
      ...(await etags(adapter, rehydrated)),
      now: new Date("2026-07-30T14:00:00.000Z"),
    });

    const secondCopyId = second.menu.items[0].imageFileId;
    expect(secondCopyId).not.toBe(firstCopyId);
    // The superseded public copy is retired rather than left orphaned.
    const oldCopy = await adapter.getFile(firstCopyId!);
    expect(oldCopy.trashed).toBe(true);
  });

  it("recreates a public copy that vanished despite a cache hit", async () => {
    const adapter = new MockDriveAdapter();
    const service = new MenuDriveService(adapter);
    const setup = await service.setup();

    const image = await service.uploadImage(setup, {
      kind: "items",
      name: "Espresso.jpg",
      mimeType: "image/webp",
      bytes: webpA,
    });
    const draft = draftWithImages([{ name: "Espresso", fileId: image.id }]);
    const first = await service.publishDraft(setup, draft, {
      ...(await etags(adapter, setup)),
      now: new Date("2026-07-30T13:00:00.000Z"),
    });

    // Someone deletes the public copy behind the app's back.
    await adapter.trashFile(first.menu.items[0].imageFileId!);

    const rehydrated = await loadFreshSetup(service);
    const second = await service.publishDraft(rehydrated, draft, {
      ...(await etags(adapter, rehydrated)),
      now: new Date("2026-07-30T14:00:00.000Z"),
    });

    const copy = await adapter.getFile(second.menu.items[0].imageFileId!);
    expect(copy.trashed).not.toBe(true);
    expect(copy.parents).toContain(rehydrated.publishedAssetsFolderId);
  });

  it("trashes every copy created before a mid-chunk failure, even in-flight ones", async () => {
    const adapter = new MockDriveAdapter();
    const service = new MenuDriveService(adapter);
    const setup = await service.setup();

    const goodImage = await service.uploadImage(setup, {
      kind: "items",
      name: "Espresso.jpg",
      mimeType: "image/webp",
      bytes: webpA,
    });

    // A managed file that is neither a public copy nor a private image, so its
    // projection fails with "forbidden" while the good photo's copy uploads.
    const badRef = setup.settingsFileId;

    // Delay uploads so the failure races a genuinely in-flight copy upload —
    // the regression trashed only ids recorded before the first rejection.
    const realUpload = adapter.uploadFile.bind(adapter);
    vi.spyOn(adapter, "uploadFile").mockImplementation(async (input) => {
      await new Promise((resolve) => setTimeout(resolve, 15));
      return realUpload(input);
    });

    const categoryId = crypto.randomUUID();
    const draft = menuDraftSchema.parse({
      ...mockDraftMenu,
      updatedAt: "2026-07-30T12:00:00.000Z",
      categories: [
        {
          id: categoryId,
          name: { en: "Hot Coffee" },
          description: {},
          imageFileId: badRef,
          sortOrder: 0,
          isVisible: true,
        },
      ],
      items: [
        {
          id: crypto.randomUUID(),
          categoryId,
          name: { en: "Espresso" },
          shortDescription: {},
          fullDescription: {},
          price: 2000,
          imageFileId: goodImage.id,
          galleryFileIds: [],
          galleryUrls: [],
          tags: [],
          dietaryLabels: [],
          allergens: [],
          variations: [],
          addOns: [],
          isAvailable: true,
          isFeatured: false,
          sortOrder: 0,
          isVisible: true,
        },
      ],
    });

    await expect(
      service.publishDraft(setup, draft, {
        ...(await etags(adapter, setup)),
        now: new Date("2026-07-30T13:00:00.000Z"),
      }),
    ).rejects.toMatchObject({ code: "forbidden" });

    // No anyone-readable copy of the private photo may survive the abort.
    const liveCopies = adapter
      .snapshot()
      .filter(
        (file) =>
          file.metadata.trashed !== true &&
          file.metadata.parents.includes(setup.publishedAssetsFolderId) &&
          file.metadata.appProperties.role === "public-asset",
      );
    expect(liveCopies).toEqual([]);
  });

  it("re-sweeps sources the persisted memo does not vouch for", async () => {
    const adapter = new MockDriveAdapter();
    const service = new MenuDriveService(adapter);
    const setup = await service.setup();

    const image = await service.uploadImage(setup, {
      kind: "items",
      name: "Espresso.jpg",
      mimeType: "image/webp",
      bytes: webpA,
    });
    const draft = draftWithImages([{ name: "Espresso", fileId: image.id }]);
    await service.publishDraft(setup, draft, {
      ...(await etags(adapter, setup)),
      now: new Date("2026-07-30T13:00:00.000Z"),
    });

    // Simulate a failed settings persist: the copy exists, but the memo entry
    // for the source was never saved.
    const settings = (await adapter.downloadJson(
      setup.settingsFileId,
    )) as Record<string, unknown>;
    await adapter.updateJsonFile(setup.settingsFileId, {
      ...settings,
      publicAssetProjectionCache: {},
    });

    const rehydrated = await loadFreshSetup(service);
    const listPermissions = vi.spyOn(adapter, "listPermissions");
    await service.publishDraft(rehydrated, draft, {
      ...(await etags(adapter, rehydrated)),
      now: new Date("2026-07-30T14:00:00.000Z"),
    });

    // The unvouched source is swept again instead of being silently skipped.
    const swept = listPermissions.mock.calls.map(([fileId]) => fileId);
    expect(swept).toContain(image.id);
  });

  it("keeps old settings files readable (cache field absent)", () => {
    const legacyId = (label: string) => `legacy_${label}`.padEnd(24, "0");
    const parsed = menuDriveSettingsSchema.parse({
      schemaVersion: 1,
      rootFolderId: legacyId("root"),
      draftMenuFileId: legacyId("draft"),
      publishedMenuFileId: legacyId("published"),
      imageRootFolderId: legacyId("imageRoot"),
      imageFolderIds: {
        logo: legacyId("logo"),
        cover: legacyId("cover"),
        categories: legacyId("categories"),
        items: legacyId("items"),
      },
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
    expect(parsed.publicAssetProjectionCache).toEqual({});
  });
});
