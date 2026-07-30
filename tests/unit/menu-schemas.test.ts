import { describe, expect, it } from "vitest";

import {
  menuDraftSchema,
  mockDraftMenu,
  mockMenu,
  publicMenuSchema,
} from "../../src/lib/menu";

describe("menu schemas", () => {
  it("accepts the complete public and draft fixtures", () => {
    expect(publicMenuSchema.parse(mockMenu)).toEqual(mockMenu);
    expect(menuDraftSchema.parse(mockDraftMenu)).toEqual(mockDraftMenu);
  });

  it("rejects unknown fields at the public boundary", () => {
    const result = publicMenuSchema.safeParse({
      ...mockMenu,
      administratorEmail: "owner@example.com",
    });

    expect(result.success).toBe(false);
  });

  it("rejects orphaned item category references", () => {
    const draft = structuredClone(mockDraftMenu);
    draft.items[0]!.categoryId =
      "1d9913a6-aebf-4d02-9262-ab581049fb96";

    const result = menuDraftSchema.safeParse(draft);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(
        result.error.issues.some(
          (issue) =>
            issue.path.join(".") === "items.0.categoryId" &&
            issue.message.includes("does not exist"),
        ),
      ).toBe(true);
    }
  });

  it("requires the configured default-language business name", () => {
    const draft = structuredClone(mockDraftMenu);
    draft.business.defaultLanguage = "ar";
    draft.business.name.ar = "";

    const result = menuDraftSchema.safeParse(draft);
    expect(result.success).toBe(false);
  });

  it("rejects compare-at prices that are not higher", () => {
    const draft = structuredClone(mockDraftMenu);
    draft.items[0]!.compareAtPrice = draft.items[0]!.price;
    expect(menuDraftSchema.safeParse(draft).success).toBe(false);
  });
});

