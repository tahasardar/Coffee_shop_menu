import { describe, expect, it } from "vitest";

import { parseImageDataUri, planPosImport } from "@/lib/menu/pos-import";

const JPEG_DATA_URI =
  "data:image/jpeg;base64," + Buffer.from([0xff, 0xd8, 0xff, 0xe0]).toString("base64");

function counter() {
  let next = 0;
  return () => `id-${(next += 1)}`;
}

const options = () => ({ decimalDigits: 0, newId: counter() });

const category = (oid: string, name: string, extra: object = {}) => ({
  _id: { $oid: oid },
  name,
  description: "",
  isActive: true,
  sortOrder: 0,
  ...extra,
});

const product = (oid: string, name: string, catOid: string, extra: object = {}) => ({
  _id: { $oid: oid },
  name,
  sellingPrice: 2000,
  category: { $oid: catOid },
  isActive: true,
  ...extra,
});

describe("planPosImport", () => {
  it("maps categories and products onto menu entities", () => {
    const plan = planPosImport(
      [category("c1", "Hot Coffee")],
      [product("p1", "Single Espresso", "c1")],
      options(),
    );

    expect(plan.categories).toHaveLength(1);
    expect(plan.items).toHaveLength(1);
    expect(plan.items[0].categoryId).toBe(plan.categories[0].id);
    expect(plan.items[0].price).toBe(2000);
    expect(plan.items[0].name).toBe("Single Espresso");
  });

  it("ignores showInPOS, which controls till buttons rather than the menu", () => {
    const plan = planPosImport(
      [category("c1", "Hot Coffee")],
      [product("p1", "Espresso", "c1", { showInPOS: false })],
      options(),
    );

    expect(plan.items[0].isVisible).toBe(true);
  });

  it("hides products the shop switched off", () => {
    const plan = planPosImport(
      [category("c1", "Hot Coffee")],
      [product("p1", "Espresso", "c1", { isActive: false })],
      options(),
    );

    expect(plan.items[0].isVisible).toBe(false);
  });

  it("scales whole-unit POS prices into minor units", () => {
    const plan = planPosImport(
      [category("c1", "Hot Coffee")],
      [product("p1", "Espresso", "c1", { sellingPrice: 20 })],
      { decimalDigits: 2, newId: counter() },
    );

    expect(plan.items[0].price).toBe(2000);
  });

  it("renumbers sortOrder per category instead of trusting posDisplayOrder", () => {
    const plan = planPosImport(
      [category("c1", "Hot Coffee"), category("c2", "Cake")],
      [
        product("p1", "A", "c1", { posDisplayOrder: 1780335041082 }),
        product("p2", "B", "c1", { posDisplayOrder: 1780335041000 }),
        product("p3", "C", "c2", { posDisplayOrder: 1780335049999 }),
      ],
      options(),
    );

    expect(plan.items.map((item) => item.sortOrder)).toEqual([0, 1, 0]);
  });

  it("skips products whose category was not imported", () => {
    const plan = planPosImport(
      [category("c1", "Hot Coffee")],
      [product("p1", "Orphan", "missing")],
      options(),
    );

    expect(plan.items).toHaveLength(0);
    expect(plan.warnings.join(" ")).toContain("Orphan");
  });

  it("skips unusable prices rather than importing a zero", () => {
    const plan = planPosImport(
      [category("c1", "Hot Coffee")],
      [product("p1", "Broken", "c1", { sellingPrice: null })],
      options(),
    );

    expect(plan.items).toHaveLength(0);
    expect(plan.warnings.join(" ")).toContain("Broken");
  });

  it("counts photos and warns about empty categories", () => {
    const plan = planPosImport(
      [
        category("c1", "Hot Coffee", { image: JPEG_DATA_URI }),
        category("c2", "Ice"),
      ],
      [product("p1", "Espresso", "c1", { image: JPEG_DATA_URI })],
      options(),
    );

    expect(plan.photoCount).toBe(2);
    expect(plan.warnings.join(" ")).toContain("Ice");
  });

  it("drops an image that is not a supported data URI", () => {
    const plan = planPosImport(
      [category("c1", "Hot Coffee")],
      [product("p1", "Espresso", "c1", { image: "https://example.com/a.jpg" })],
      options(),
    );

    expect(plan.items[0].image).toBeUndefined();
    expect(plan.photoCount).toBe(0);
  });

  it("rejects a payload that is not an array", () => {
    expect(() => planPosImport({}, [], options())).toThrow(/must contain a JSON array/);
  });
});

describe("parseImageDataUri", () => {
  it("decodes a supported image", () => {
    const parsed = parseImageDataUri(JPEG_DATA_URI);
    expect(parsed?.mimeType).toBe("image/jpeg");
    expect(Array.from(parsed?.bytes ?? [])).toEqual([0xff, 0xd8, 0xff, 0xe0]);
  });

  it("returns null for an unsupported type", () => {
    expect(parseImageDataUri("data:image/gif;base64,AAAA")).toBeNull();
  });
});
