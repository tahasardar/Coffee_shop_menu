import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/auth/request-access", () => ({
  adminAccessErrorResponse: () => null,
  requireGoogleDriveTokenProvider: () => {
    throw new Error("Drive OAuth must not be used in mock storage mode.");
  },
}));

import { MockDriveAdapter } from "../../src/lib/drive/mock-adapter";
import {
  isPristineBundledSampleMenu,
  mockDraftMenu,
} from "../../src/lib/menu/mock-data";
import { menuDraftSchema, publicMenuSchema } from "../../src/lib/menu/schemas";
import { MenuDriveService } from "../../src/lib/server/drive/menu-drive-service";

const ORIGIN = "http://localhost:3000";

// Minimal RIFF/WEBP container: enough for magic-number detection.
const tinyWebp = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x04, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);

/** A menu the owner built themselves: fresh UUIDs, unlike the bundled sample. */
function ownerDraft(options: {
  categoryImageFileId?: string;
  itemImageFileId?: string;
}) {
  const categoryId = crypto.randomUUID();
  return menuDraftSchema.parse({
    ...mockDraftMenu,
    updatedAt: "2026-07-30T12:00:00.000Z",
    categories: [
      {
        id: categoryId,
        name: { en: "Hot Coffee" },
        description: {},
        imageFileId: options.categoryImageFileId ?? null,
        sortOrder: 0,
        isVisible: true,
      },
    ],
    items: [
      {
        id: crypto.randomUUID(),
        categoryId,
        name: { en: "Turkish Coffee" },
        shortDescription: {},
        fullDescription: {},
        price: 3000,
        imageFileId: options.itemImageFileId ?? null,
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
}

async function publishEtags(adapter: MockDriveAdapter, setup: {
  draftMenuFileId: string;
  publishedMenuFileId: string;
}) {
  const [draft, published] = await Promise.all([
    adapter.getFile(setup.draftMenuFileId),
    adapter.getFile(setup.publishedMenuFileId),
  ]);
  return {
    expectedDraftEtag: draft.etag,
    expectedPublishedEtag: published.etag,
  };
}

describe("isPristineBundledSampleMenu", () => {
  it("recognises the untouched bundled sample", () => {
    expect(isPristineBundledSampleMenu(mockDraftMenu)).toBe(true);
  });

  it("treats an edited sample entry as the owner's work, not the sample", () => {
    // Owners are expected to build their menu by editing the demo entries,
    // which keeps the sample's IDs. Classifying that as "sample" would make a
    // real menu eligible to be silently replaced by recovery.
    const renamed = {
      ...mockDraftMenu,
      items: mockDraftMenu.items.map((item, index) =>
        index === 0 ? { ...item, name: { en: "House Blend" } } : item,
      ),
    };
    expect(isPristineBundledSampleMenu(renamed)).toBe(false);

    const repriced = {
      ...mockDraftMenu,
      items: mockDraftMenu.items.map((item, index) =>
        index === 0 ? { ...item, price: item.price + 500 } : item,
      ),
    };
    expect(isPristineBundledSampleMenu(repriced)).toBe(false);
  });

  it("rejects owner-created, emptied, and partially deleted menus", () => {
    expect(isPristineBundledSampleMenu(ownerDraft({}))).toBe(false);
    expect(
      isPristineBundledSampleMenu({ categories: [], items: [] }),
    ).toBe(false);
    expect(
      isPristineBundledSampleMenu({
        categories: mockDraftMenu.categories,
        items: [],
      }),
    ).toBe(false);
  });

  it("ignores entry order and translation key order", () => {
    const shuffled = {
      ...mockDraftMenu,
      items: [...mockDraftMenu.items].reverse(),
      categories: [...mockDraftMenu.categories].reverse(),
    };
    expect(isPristineBundledSampleMenu(shuffled)).toBe(true);
  });
});

describe("MenuDriveService.rebuildDraftFromPublished", () => {
  it("rebuilds the draft from published and remaps photos to private originals", async () => {
    const adapter = new MockDriveAdapter();
    const service = new MenuDriveService(adapter);
    const setup = await service.setup();

    const categoryImage = await service.uploadImage(setup, {
      kind: "categories",
      name: "Hot Coffee.jpg",
      mimeType: "image/webp",
      bytes: tinyWebp,
    });
    const itemImage = await service.uploadImage(setup, {
      kind: "items",
      name: "Turkish Coffee.jpg",
      mimeType: "image/webp",
      bytes: tinyWebp,
    });

    const draft = ownerDraft({
      categoryImageFileId: categoryImage.id,
      itemImageFileId: itemImage.id,
    });
    await service.publishDraft(setup, draft, {
      ...(await publishEtags(adapter, setup)),
      now: new Date("2026-07-30T13:00:00.000Z"),
    });

    // The poisoned state: draft reverted to the sample, published intact.
    await service.saveDraft(setup.draftMenuFileId, mockDraftMenu, {
      now: new Date("2026-07-30T14:00:00.000Z"),
      allowSampleReset: true,
    });
    expect(
      isPristineBundledSampleMenu(
        await service.loadDraft(setup.draftMenuFileId),
      ),
    ).toBe(true);

    const { draft: rebuilt } = await service.rebuildDraftFromPublished(
      setup,
      new Date("2026-07-30T15:00:00.000Z"),
    );

    expect(rebuilt.items).toHaveLength(1);
    expect(rebuilt.items[0].name.en).toBe("Turkish Coffee");
    expect(rebuilt.items[0].price).toBe(3000);
    // Published references the content-addressed public copies; the rebuilt
    // draft must point back at the private originals so the admin can preview.
    const published = publicMenuSchema.parse(
      await adapter.downloadJson(setup.publishedMenuFileId),
    );
    expect(published.items[0].imageFileId).not.toBe(itemImage.id);
    expect(rebuilt.items[0].imageFileId).toBe(itemImage.id);
    expect(rebuilt.categories[0].imageFileId).toBe(categoryImage.id);
    expect(rebuilt.revision).toBe(published.revision);

    // And the recovery is persisted, not just returned.
    const persisted = await service.loadDraft(setup.draftMenuFileId);
    expect(persisted.items[0].name.en).toBe("Turkish Coffee");
    expect(isPristineBundledSampleMenu(persisted)).toBe(false);
  });

  it("refuses to recover when the published menu is still the sample", async () => {
    const adapter = new MockDriveAdapter();
    const service = new MenuDriveService(adapter);
    const setup = await service.setup();

    await expect(
      service.rebuildDraftFromPublished(setup),
    ).rejects.toMatchObject({ code: "configuration" });
  });

  it("refuses to recover over a draft that is no longer the sample", async () => {
    const adapter = new MockDriveAdapter();
    const service = new MenuDriveService(adapter);
    const setup = await service.setup();

    const draft = ownerDraft({});
    await service.publishDraft(setup, draft, {
      ...(await publishEtags(adapter, setup)),
      now: new Date("2026-07-30T13:00:00.000Z"),
    });

    // Another tab saved real work; the draft is no longer the sample, so
    // recovery must not replace it even though a caller asked for it.
    const stored = await service.loadDraft(setup.draftMenuFileId);
    expect(isPristineBundledSampleMenu(stored)).toBe(false);

    await expect(
      service.rebuildDraftFromPublished(setup),
    ).rejects.toMatchObject({ code: "conflict" });

    const after = await service.loadDraft(setup.draftMenuFileId);
    expect(after.items[0].name.en).toBe("Turkish Coffee");
  });
});

describe("saveDraft sample-overwrite guard", () => {
  async function realDraftWorkspace() {
    const adapter = new MockDriveAdapter();
    const service = new MenuDriveService(adapter);
    const setup = await service.setup();
    await service.saveDraft(setup.draftMenuFileId, ownerDraft({}), {
      now: new Date("2026-07-30T12:30:00.000Z"),
    });
    return { adapter, service, setup };
  }

  it("refuses to replace a real menu with the bundled sample", async () => {
    const { service, setup } = await realDraftWorkspace();

    await expect(
      service.saveDraft(setup.draftMenuFileId, mockDraftMenu, {
        now: new Date("2026-07-30T13:00:00.000Z"),
      }),
    ).rejects.toMatchObject({ code: "conflict" });

    const after = await service.loadDraft(setup.draftMenuFileId);
    expect(after.items[0].name.en).toBe("Turkish Coffee");
  });

  it("allows a deliberate reset to the sample", async () => {
    const { service, setup } = await realDraftWorkspace();

    await service.saveDraft(setup.draftMenuFileId, mockDraftMenu, {
      now: new Date("2026-07-30T13:00:00.000Z"),
      allowSampleReset: true,
    });

    expect(
      isPristineBundledSampleMenu(
        await service.loadDraft(setup.draftMenuFileId),
      ),
    ).toBe(true);
  });

  it("still allows ordinary edits that are not the sample", async () => {
    const { service, setup } = await realDraftWorkspace();
    // One draft, then edited: two calls would mint fresh UUIDs and orphan the
    // item from its category.
    const base = ownerDraft({});
    const edited = menuDraftSchema.parse({
      ...base,
      items: base.items.map((item) => ({ ...item, price: 4500 })),
    });

    await service.saveDraft(setup.draftMenuFileId, edited, {
      now: new Date("2026-07-30T13:00:00.000Z"),
    });

    const after = await service.loadDraft(setup.draftMenuFileId);
    expect(after.items[0].price).toBe(4500);
  });
});

describe("POST /api/drive/draft/recover (mock storage mode)", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("MENU_STORAGE_MODE", "mock");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", ORIGIN);
    vi.resetModules();
  });

  function mutation(
    path: string,
    body?: string,
    headers: Record<string, string> = {},
  ): Request {
    return new Request(`${ORIGIN}${path}`, {
      method: "POST",
      headers: {
        origin: ORIGIN,
        host: "localhost:3000",
        "content-type": "application/json",
        ...headers,
      },
      ...(body === undefined ? {} : { body }),
    });
  }

  it("returns 409 before anything real was published, then restores after", async () => {
    const setupRoute = await import("@/app/api/drive/setup/route");
    await setupRoute.POST(mutation("/api/drive/setup"));

    const recoverRoute = await import(
      "@/app/api/drive/draft/recover/route"
    );
    const refused = await recoverRoute.POST(
      mutation("/api/drive/draft/recover"),
    );
    expect(refused.status).toBe(409);

    // Publish an owner menu through the routes.
    const draftRoute = await import("@/app/api/drive/draft/route");
    const loaded = await draftRoute.GET(
      new Request(`${ORIGIN}/api/drive/draft`),
    );
    const draftEtag = loaded.headers.get("etag")!;
    const publishedEtag = loaded.headers.get("x-published-etag")!;

    const draft = ownerDraft({});
    const publishRoute = await import("@/app/api/drive/publish/route");
    const publishResponse = await publishRoute.POST(
      mutation("/api/drive/publish", JSON.stringify(draft), {
        "x-draft-etag": draftEtag,
        "x-published-etag": publishedEtag,
      }),
    );
    expect(publishResponse.status).toBe(200);

    // Poison the draft back to the sample, as a lost import would.
    const poisonedEtag = publishResponse.headers.get("x-draft-etag")!;
    const putSample = (extraHeaders: Record<string, string> = {}) =>
      draftRoute.PUT(
        new Request(`${ORIGIN}/api/drive/draft`, {
          method: "PUT",
          headers: {
            origin: ORIGIN,
            host: "localhost:3000",
            "content-type": "application/json",
            "if-match": poisonedEtag,
            ...extraHeaders,
          },
          body: JSON.stringify(mockDraftMenu),
        }),
      );

    // A stale tab replaying the sample is refused outright.
    expect((await putSample()).status).toBe(409);

    // Only a deliberate reset may do it.
    const poison = await putSample({ "x-allow-sample-reset": "1" });
    expect(poison.status).toBe(200);

    const recovered = await recoverRoute.POST(
      mutation("/api/drive/draft/recover"),
    );
    expect(recovered.status).toBe(200);
    expect(recovered.headers.get("etag")).toBeTruthy();
    expect(recovered.headers.get("x-published-etag")).toBeTruthy();
    const body = menuDraftSchema.parse(await recovered.json());
    expect(body.items).toHaveLength(1);
    expect(body.items[0].name.en).toBe("Turkish Coffee");
    expect(isPristineBundledSampleMenu(body)).toBe(false);
  });
});
