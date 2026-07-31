/**
 * Maps a POS inventory export (MongoDB extended JSON) onto the menu's own
 * shape.
 *
 * The export carries stock-keeping fields the menu has no use for — barcodes,
 * cost and wholesale prices, suppliers, batch numbers, expiry dates, tax rates,
 * packet and per-gram pricing — so only the handful that describe a sellable
 * thing are read. Everything else is dropped rather than parked in a field that
 * would eventually surface on a customer's screen.
 *
 * Deliberately free of React and of Drive access so the mapping can be tested
 * on its own; uploading photos and writing the draft happen in the caller.
 */

const DATA_URI_PATTERN = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/;

/** Present on a POS record; anything not listed here is ignored on purpose. */
type PosRecord = Record<string, unknown>;

export type PlannedCategory = {
  sourceId: string;
  id: string;
  name: string;
  description: string;
  image?: string;
  isVisible: boolean;
  sortOrder: number;
};

export type PlannedItem = {
  sourceId: string;
  id: string;
  categoryId: string;
  name: string;
  price: number;
  image?: string;
  isVisible: boolean;
  sortOrder: number;
};

export type ImportPlan = {
  categories: PlannedCategory[];
  items: PlannedItem[];
  /** Records that could not be mapped, phrased for the owner rather than the log. */
  warnings: string[];
  photoCount: number;
};

export type PlanOptions = {
  /**
   * Menu prices are stored in minor units while a POS sells in whole currency
   * units, so a 2-decimal currency has to be scaled. Iraqi dinar has none,
   * which makes this a no-op for the common case.
   */
  decimalDigits: number;
  newId: () => string;
};

function readObjectId(value: unknown): string | null {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (value && typeof value === "object") {
    const oid = (value as { $oid?: unknown }).$oid;
    if (typeof oid === "string" && oid.trim()) return oid.trim();
  }
  return null;
}

function readText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function readImage(value: unknown): string | undefined {
  return typeof value === "string" && DATA_URI_PATTERN.test(value)
    ? value
    : undefined;
}

/**
 * Splits a base64 data URI into the parts an upload needs. Returns null for
 * anything that is not one of the image types the menu accepts, so a corrupt
 * or oversized field degrades to "no photo" instead of failing the import.
 */
export function parseImageDataUri(
  value: string,
): { mimeType: string; bytes: Uint8Array } | null {
  const match = DATA_URI_PATTERN.exec(value);
  if (!match) return null;
  try {
    const binary = atob(match[2].replace(/\s/g, ""));
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    return bytes.byteLength > 0 ? { mimeType: match[1], bytes } : null;
  } catch {
    return null;
  }
}

function asArray(value: unknown, label: string): PosRecord[] {
  if (!Array.isArray(value)) {
    throw new Error(`The ${label} file must contain a JSON array.`);
  }
  return value as PosRecord[];
}

export function planPosImport(
  rawCategories: unknown,
  rawProducts: unknown,
  { decimalDigits, newId }: PlanOptions,
): ImportPlan {
  const warnings: string[] = [];
  const categoryRecords = asArray(rawCategories, "categories");
  const productRecords = asArray(rawProducts, "products");

  const categories: PlannedCategory[] = [];
  const idBySourceId = new Map<string, string>();

  categoryRecords.forEach((record, index) => {
    const sourceId = readObjectId(record._id);
    const name = readText(record.name);
    if (!sourceId || !name) {
      warnings.push(`Category ${index + 1} has no name and was skipped.`);
      return;
    }
    if (idBySourceId.has(sourceId)) {
      warnings.push(`Category "${name}" appears twice and was imported once.`);
      return;
    }

    const id = newId();
    idBySourceId.set(sourceId, id);
    categories.push({
      sourceId,
      id,
      name,
      description: readText(record.description),
      image: readImage(record.image),
      // `isActive` is the shop-wide switch. The export's `showInPOS` flag is
      // deliberately ignored: it controls till buttons, and importing it would
      // hide most of the menu.
      isVisible: record.isActive !== false,
      // Every exported category shares sortOrder 0, so file order decides.
      sortOrder: index,
    });
  });

  const items: PlannedItem[] = [];
  const perCategoryCount = new Map<string, number>();
  const scale = 10 ** decimalDigits;

  productRecords.forEach((record, index) => {
    const name = readText(record.name);
    if (!name) {
      warnings.push(`Product ${index + 1} has no name and was skipped.`);
      return;
    }

    const sourceCategoryId = readObjectId(record.category);
    const categoryId = sourceCategoryId
      ? idBySourceId.get(sourceCategoryId)
      : undefined;
    if (!categoryId) {
      warnings.push(`"${name}" belongs to no imported category and was skipped.`);
      return;
    }

    const rawPrice = record.sellingPrice;
    if (typeof rawPrice !== "number" || !Number.isFinite(rawPrice) || rawPrice < 0) {
      warnings.push(`"${name}" has no usable price and was skipped.`);
      return;
    }
    const price = Math.round(rawPrice * scale);

    const sortOrder = perCategoryCount.get(categoryId) ?? 0;
    perCategoryCount.set(categoryId, sortOrder + 1);

    items.push({
      sourceId: readObjectId(record._id) ?? `${index}`,
      id: newId(),
      categoryId,
      name,
      price,
      image: readImage(record.image),
      isVisible: record.isActive !== false,
      // `posDisplayOrder` is a raw timestamp, so position within the category
      // is renumbered from the file order instead.
      sortOrder,
    });
  });

  const emptyCategories = categories.filter(
    (category) => !items.some((item) => item.categoryId === category.id),
  );
  for (const category of emptyCategories) {
    warnings.push(`"${category.name}" has no products and will be empty.`);
  }

  const photoCount =
    categories.filter((category) => category.image).length +
    items.filter((item) => item.image).length;

  return { categories, items, warnings, photoCount };
}
