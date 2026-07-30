import { describe, expect, it } from "vitest";

import {
  mockDraftMenu,
  publicMenuSchema,
  sanitizeForPublish,
  validateMenuForPublish,
} from "../../src/lib/menu";

describe("public menu sanitization", () => {
  it("removes private notes, administrator data, hidden categories and items", () => {
    const draft = structuredClone(mockDraftMenu);
    draft.business.internalNotes = "bank PIN: private";
    draft.privateMetadata = {
      administratorEmails: ["owner@example.com"],
      internalNotes: "refresh-token-secret",
    };
    draft.categories[1]!.isVisible = false;
    draft.categories[1]!.internalNotes = "margin data";
    draft.items[0]!.internalNotes = "supplier secret";
    draft.items[0]!.imageFileId = "1AbCdEfGhIjKlMnOpQrStUvWxYz";
    draft.items[0]!.imageUrl =
      "/api/drive/assets/1AbCdEfGhIjKlMnOpQrStUvWxYz";
    draft.items[2]!.isVisible = false;
    draft.business.contacts.website = "javascript:alert(1)";
    draft.business.address.googleMapsUrl = "http://127.0.0.1/admin";

    const published = sanitizeForPublish(draft, {
      revision: 9,
      publishedAt: "2026-07-30T12:00:00.000Z",
    });
    const serialized = JSON.stringify(published);

    expect(published.revision).toBe(9);
    expect(
      published.categories.some(
        (category) => category.id === draft.categories[1]!.id,
      ),
    ).toBe(false);
    expect(
      published.items.some(
        (item) => item.categoryId === draft.categories[1]!.id,
      ),
    ).toBe(false);
    expect(
      published.items.some((item) => item.id === draft.items[2]!.id),
    ).toBe(false);
    expect(published.business.contacts.website).toBeUndefined();
    expect(published.business.address.googleMapsUrl).toBeUndefined();
    expect(published.items[0]!.imageFileId).toBe(
      "1AbCdEfGhIjKlMnOpQrStUvWxYz",
    );
    expect(published.items[0]!.imageUrl).toBeNull();
    expect(serialized).not.toContain("administratorEmails");
    expect(serialized).not.toContain("internalNotes");
    expect(serialized).not.toContain("refresh-token-secret");
    expect(serialized).not.toContain("isVisible");
    expect(publicMenuSchema.parse(published)).toEqual(published);
  });

  it("returns human-readable publish errors", () => {
    const invalid = structuredClone(mockDraftMenu);
    invalid.business.languages = [];

    const result = validateMenuForPublish(invalid);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.issues[0]).toEqual(
        expect.objectContaining({
          path: expect.any(String),
          message: expect.any(String),
        }),
      );
    }
  });
});
